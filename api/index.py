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
