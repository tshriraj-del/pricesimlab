"""
api/index.py — FastAPI app exposed as a single Vercel Python serverless function.

Vercel's @vercel/python runtime detects the module-level `app` (an ASGI app) and
serves it. `vercel.json` rewrites every `/api/*` request to this function, and
FastAPI routes internally — so one cold-startable function backs the whole API.

All numeric work is delegated to `_engine` (pure, numpy-only). `_llm` handles the
optional Claude call server-side so the API key never reaches the browser.
"""

import os
import sys
from typing import List, Optional

# Ensure this file's own directory (api/) is on sys.path so the sibling helper
# modules (_engine, _llm, _baseline) import correctly. Locally we run uvicorn
# with `--app-dir api`, but Vercel's runtime imports this file without that, so
# without this line `import _engine` raises ModuleNotFoundError -> HTTP 500.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

import _engine as engine
import _llm as llm
import _platforms as platforms
import _geo as geo
import _competitive as competitive

try:
    from _baseline import ROWS as BASELINE_ROWS
except Exception:  # pragma: no cover - baseline is generated; fall back to empty
    BASELINE_ROWS = []

app = FastAPI(title="PriceSimLab API", version="2.0.0")

# CORS: permissive for the demo so the Next.js dev server (and the deployed
# frontend) can call the API. Tighten to a known origin in production if needed.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Request/response schemas
# ---------------------------------------------------------------------------

class ScenarioModel(BaseModel):
    """Mirrors engine.Scenario; defaults keep partial payloads valid."""
    name: str = "Scenario"
    base_price_per_mile: float = 1.20
    avg_trip_miles: float = 6.0
    surge_min: float = 1.0
    surge_max: float = 3.0
    elasticity: float = -0.8
    fleet_availability: float = 70.0
    time_slot: str = "Morning Peak"
    zone_type: str = "Downtown"
    demand_index: float = 1.0
    energy_cost_per_mile: float = 0.05
    owner_share: float = 0.70
    fixed_cost_per_trip: float = 0.90
    platform: str = ""
    city: str = ""

    def to_engine(self) -> engine.Scenario:
        return engine.Scenario.from_dict(self.model_dump())


class SimulateRequest(BaseModel):
    scenarios: List[ScenarioModel] = Field(..., min_length=1, max_length=3)


class ScenarioRequest(BaseModel):
    scenario: ScenarioModel


class OptimizeRequest(BaseModel):
    scenario: ScenarioModel
    objective: str = "platform_margin"


class MonteCarloRequest(BaseModel):
    scenario: ScenarioModel
    runs: int = 10000
    elasticity_sigma: float = 0.20
    demand_sigma: float = 0.15
    energy_sigma: float = 0.15
    seed: Optional[int] = 42


class SummaryRequest(BaseModel):
    scenarios: List[ScenarioModel] = Field(..., min_length=1, max_length=3)


# ---------------------------------------------------------------------------
# Routes  (paths carry the /api prefix because Vercel preserves the original URL)
# ---------------------------------------------------------------------------

@app.get("/api/health")
def health():
    return {"status": "ok", "service": "PriceSimLab API", "version": "2.0.0"}


@app.get("/api/meta")
def meta():
    """Enums + defaults so the frontend stays in sync with the engine."""
    return {
        "time_slots": engine.VALID_TIME_SLOTS,
        "zones": engine.VALID_ZONES,
        "defaults": engine.Scenario(name="Default").to_dict(),
        "healthy_owner_share": engine.HEALTHY_OWNER_SHARE,
        "platforms": {k: v.to_dict() for k, v in platforms.PLATFORMS.items()},
        "cities": {k: v.to_dict() for k, v in platforms.CITIES.items()},
    }


@app.post("/api/simulate")
def simulate(req: SimulateRequest):
    scns = [s.to_engine() for s in req.scenarios]
    results = engine.simulate_many(scns)
    return {"results": results, "winners": engine.best_scenario_per_metric(results)}


@app.post("/api/sensitivity")
def sensitivity(req: ScenarioRequest):
    scn = req.scenario.to_engine()
    return {
        "curve": engine.surge_sensitivity_curve(scn),
        "heatmap": engine.margin_heatmap_grid(scn),
    }


@app.post("/api/optimize")
def optimize(req: OptimizeRequest):
    return engine.optimize_surge(req.scenario.to_engine(), objective=req.objective)


@app.post("/api/montecarlo")
def montecarlo(req: MonteCarloRequest):
    # Clamp runs so a hostile payload can't blow the function time budget.
    runs = int(max(1000, min(req.runs, 50000)))
    return engine.monte_carlo(
        req.scenario.to_engine(), runs=runs,
        elasticity_sigma=req.elasticity_sigma, demand_sigma=req.demand_sigma,
        energy_sigma=req.energy_sigma, seed=req.seed,
    )


@app.get("/api/baseline")
def baseline():
    """Historical rows + simple aggregates for the baseline overlay."""
    rows = BASELINE_ROWS
    if not rows:
        return {"rows": [], "aggregates": {}}

    def avg(key):
        return sum(r[key] for r in rows) / len(rows)

    return {
        "rows": rows,
        "aggregates": {
            "avg_fare": avg("avg_fare"),
            "avg_trips": avg("trips"),
            "avg_conversion": avg("conversion_rate"),
            "avg_revenue": avg("revenue"),
            "avg_margin": avg("margin"),
        },
    }


@app.get("/api/calibrate")
def calibrate():
    """Fit elasticity from the historical baseline (pooled + per-zone)."""
    return engine.calibrate_elasticity(BASELINE_ROWS)


@app.post("/api/summary")
def summary(req: SummaryRequest):
    """Recompute server-side (single source of truth) then ask Claude/fallback."""
    scns = [s.to_engine() for s in req.scenarios]
    results = engine.simulate_many(scns)
    return llm.generate_summary(results)


@app.get("/api/platforms/{platform_id}/cities/{city_id}")
def platform_city_preset(platform_id: str, city_id: str):
    """Get merged scenario defaults for a platform in a specific city."""
    overrides = platforms.apply_city_to_platform(platform_id, city_id)
    if not overrides:
        return {"error": "Unknown platform or city"}
    plat = platforms.PLATFORMS[platform_id]
    city = platforms.CITIES[city_id]
    return {
        "platform": plat.to_dict(),
        "city": city.to_dict(),
        "scenario_defaults": overrides,
    }


@app.get("/api/compare/{city_id}")
def cross_platform(city_id: str):
    """Compare all platforms in a single city."""
    if city_id not in platforms.CITIES:
        return {"error": "Unknown city"}
    comparisons = platforms.cross_platform_comparison(city_id)
    results = []
    for c in comparisons:
        defaults = c["scenario_defaults"]
        scn = engine.Scenario(
            name=f"{c['platform']['name']} — {c['city']['name']}",
            **{k: v for k, v in defaults.items()},
            fleet_availability=70.0,
            time_slot="Morning Peak",
            zone_type="Downtown",
        )
        sim = engine.simulate_scenario(scn)
        results.append({
            **c,
            "simulation": sim,
        })
    return {"city": platforms.CITIES[city_id].to_dict(), "platforms": results}


# ---------------------------------------------------------------------------
# Geospatial H3 endpoints
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Competitive dynamics endpoints
# ---------------------------------------------------------------------------

@app.get("/api/competitive/equilibrium/{city_id}")
def equilibrium(city_id: str, regulation: str = "free_market"):
    """Nash equilibrium pricing for all platforms in a city."""
    return competitive.find_equilibrium(city_id, regulation)


@app.get("/api/competitive/regulation-impact/{city_id}")
def regulation_impact(city_id: str):
    """Compare all regulatory scenarios for a city."""
    return competitive.regulatory_impact(city_id)


@app.get("/api/competitive/subscription/{city_id}/{platform_id}")
def subscription_analysis(city_id: str, platform_id: str):
    """Break-even and LTV analysis for a subscription tier."""
    return competitive.subscription_analysis(city_id, platform_id)


@app.get("/api/competitive/meta")
def competitive_meta():
    """Static metadata for the competitive dynamics UI."""
    return {
        "regulations": {k: v.to_dict() for k, v in competitive.REGULATIONS.items()},
        "subscriptions": {k: v.to_dict() for k, v in competitive.SUBSCRIPTIONS.items()},
    }


# ---------------------------------------------------------------------------
# Geospatial H3 endpoints
# ---------------------------------------------------------------------------

@app.get("/api/geo/{city_id}/{platform_id}")
def geo_snapshot(
    city_id: str,
    platform_id: str,
    hour: int = 9,
    total_demand: float = 5000,
    total_fleet: float = 3000,
    seed: int = 42,
):
    """Per-hex H3 simulation snapshot as GeoJSON."""
    return geo.simulate_city_snapshot(
        city_id, platform_id,
        hour=hour, total_demand=total_demand,
        total_fleet=total_fleet, seed=seed,
    )


@app.get("/api/geo/{city_id}/{platform_id}/timeseries")
def geo_timeseries(
    city_id: str,
    platform_id: str,
    start_hour: int = 6,
    n_hours: int = 18,
    total_demand: float = 5000,
    total_fleet: float = 3000,
    seed: int = 42,
):
    """Multi-hour time-series simulation with fleet repositioning."""
    return geo.simulate_time_series(
        city_id, platform_id,
        start_hour=start_hour, n_hours=min(n_hours, 24),
        total_demand=total_demand, total_fleet=total_fleet,
        seed=seed,
    )
