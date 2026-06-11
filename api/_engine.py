"""
_engine.py — Core pricing simulation logic for PriceSimLab (Tesla Robotaxi edition).

Pure functions only: no web framework, no I/O, no global state. numpy is the
ONLY third-party dependency so the Vercel serverless bundle stays small and cold
starts stay fast (we deliberately avoid pandas/scipy at runtime — see README).

Domain model — Tesla Robotaxi network
-------------------------------------
A two-sided autonomous ride network. One side is rider *demand*; the other is
*fleet supply* — Teslas made available to the network (a mix of Tesla-owned
vehicles and owner-contributed cars, per the Tesla Network vision). A dynamic
price (base $/mile lifted by a surge multiplier) moves demand via elasticity and
interacts with available fleet capacity to determine completed trips. From trips
we derive revenue, energy cost, fleet-owner payouts, and Tesla's platform margin.

The two-sided tension we model: price too low and Tesla's margin collapses; price
too high and riders are priced out (conversion craters); pay owners too little
and they pull cars from the network (supply churn). The simulator surfaces all
three before a pricing change ships.
"""

from dataclasses import dataclass, asdict
from typing import Dict, List, Optional

import numpy as np


# ---------------------------------------------------------------------------
# Economic assumptions / constants
# ---------------------------------------------------------------------------

# Baseline rider requests in a zone/time-slot at demand_index == 1.0. This is the
# total addressable demand before any price adjustment.
BASELINE_REQUESTS = 1000

# Default share of gross revenue paid out to fleet owners who contribute their
# Teslas to the network. Tesla keeps the remainder before energy + fixed costs.
# Analogous to a driver take rate, but here it incentivizes *supply* (cars), so
# if it drops too low owners pull vehicles -> supply churn.
DEFAULT_OWNER_SHARE = 0.70

# If owner payouts fall below this fraction of gross revenue, flag supply-churn
# risk (owners earn too little to keep cars in the network).
HEALTHY_OWNER_SHARE = 0.65

# Time-of-day demand modifiers (diurnal pattern). Peaks pull demand up.
TIME_SLOT_DEMAND_FACTOR = {
    "Morning Peak": 1.25,
    "Afternoon Off-Peak": 0.85,
    "Evening Peak": 1.30,
    "Late Night": 0.70,
}

# Zone demand modifiers. Airport/Downtown concentrate demand.
ZONE_DEMAND_FACTOR = {
    "Downtown": 1.20,
    "Suburbs": 0.80,
    "Airport": 1.15,
    "Campus": 0.95,
}

VALID_TIME_SLOTS = list(TIME_SLOT_DEMAND_FACTOR.keys())
VALID_ZONES = list(ZONE_DEMAND_FACTOR.keys())


# ---------------------------------------------------------------------------
# Scenario data structure
# ---------------------------------------------------------------------------

@dataclass
class Scenario:
    """A single named Robotaxi pricing scenario."""

    name: str
    base_price_per_mile: float = 1.20   # base fare, $ per mile, before surge
    avg_trip_miles: float = 6.0         # avg trip length (drives revenue + energy)
    surge_min: float = 1.0
    surge_max: float = 3.0
    elasticity: float = -0.8            # price elasticity of demand (negative)
    fleet_availability: float = 70.0    # % of fleet online & charged (0-100)
    time_slot: str = "Morning Peak"
    zone_type: str = "Downtown"
    demand_index: float = 1.0           # demand vs baseline (0.5-2.0)
    energy_cost_per_mile: float = 0.05  # electricity cost per mile (Tesla efficiency)
    owner_share: float = DEFAULT_OWNER_SHARE
    fixed_cost_per_trip: float = 0.90   # cleaning, support, insurance, depreciation

    def to_dict(self) -> Dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: Dict) -> "Scenario":
        """Build a Scenario from a (possibly partial) dict, ignoring unknowns."""
        fields = cls.__dataclass_fields__.keys()
        clean = {k: v for k, v in d.items() if k in fields}
        return cls(**clean)


# ---------------------------------------------------------------------------
# Surge selection
# ---------------------------------------------------------------------------

def choose_surge_multiplier(
    demand_index: float,
    fleet_availability: float,
    surge_min: float,
    surge_max: float,
) -> float:
    """
    Pick a surge multiplier in [surge_min, surge_max] from the supply/demand
    balance.

    Rule:
      * High demand AND tight fleet  -> max surge (ration scarce cars by price).
      * Low demand OR abundant fleet -> min surge (no need to price-ration).
      * Otherwise -> linear interpolation on a blended "marketplace stress" score.
    """
    fleet_frac = fleet_availability / 100.0

    if demand_index > 1.2 and fleet_frac < 0.60:
        return surge_max
    if demand_index < 0.8 or fleet_frac > 0.80:
        return surge_min

    # Demand pressure normalized over the [0.8, 1.2] window.
    demand_pressure = float(np.clip((demand_index - 0.8) / 0.4, 0.0, 1.0))
    # Fleet scarcity normalized over the [80%, 60%] window (less fleet => scarcer).
    fleet_scarcity = float(np.clip((0.80 - fleet_frac) / 0.20, 0.0, 1.0))

    stress = 0.5 * demand_pressure + 0.5 * fleet_scarcity
    return float(surge_min + stress * (surge_max - surge_min))


# ---------------------------------------------------------------------------
# Demand / fulfillment
# ---------------------------------------------------------------------------

def total_demand_requests(
    demand_index: float, time_slot: str, zone_type: str
) -> float:
    """Total rider requests before price adjustment."""
    slot = TIME_SLOT_DEMAND_FACTOR.get(time_slot, 1.0)
    zone = ZONE_DEMAND_FACTOR.get(zone_type, 1.0)
    return BASELINE_REQUESTS * demand_index * slot * zone


def adjusted_demand(
    base_requests: float,
    base_price: float,
    effective_price: float,
    elasticity: float,
) -> float:
    """
    Constant-elasticity demand response:
        new_quantity = base_quantity * (1 + elasticity * %Δprice)
    elasticity is negative, so a higher price reduces quantity. Clamp at 0.
    """
    if base_price <= 0:
        return base_requests
    pct_price_change = (effective_price - base_price) / base_price
    demand = base_requests * (1.0 + elasticity * pct_price_change)
    return max(demand, 0.0)


def fulfillment(demand_after_price: float, fleet_availability: float) -> float:
    """
    Completed trips = min(demand, available fleet capacity). You can only complete
    a trip when both a rider wants it AND a vehicle is available.
    """
    fleet_capacity = (fleet_availability / 100.0) * BASELINE_REQUESTS
    return max(min(demand_after_price, fleet_capacity), 0.0)


# ---------------------------------------------------------------------------
# Full single-scenario simulation
# ---------------------------------------------------------------------------

def _financials(scn: Scenario, surge: float) -> Dict:
    """Core arithmetic shared by simulate / optimize / monte carlo."""
    effective_price = scn.base_price_per_mile * surge          # $ per mile
    effective_fare = effective_price * scn.avg_trip_miles      # $ per trip

    requests = total_demand_requests(
        scn.demand_index, scn.time_slot, scn.zone_type
    )
    # Demand responds to per-mile price change (same % as per-trip change).
    demand_after_price = adjusted_demand(
        requests, scn.base_price_per_mile, effective_price, scn.elasticity
    )
    trips = fulfillment(demand_after_price, scn.fleet_availability)

    gross_revenue = effective_fare * trips
    energy_cost = trips * scn.avg_trip_miles * scn.energy_cost_per_mile
    owner_earnings = gross_revenue * scn.owner_share
    # Tesla's platform margin: revenue minus owner payouts, energy, and fixed
    # per-trip costs (cleaning, support, insurance, depreciation allocation).
    platform_margin = (
        gross_revenue
        - owner_earnings
        - energy_cost
        - scn.fixed_cost_per_trip * trips
    )

    fleet_capacity = (scn.fleet_availability / 100.0) * BASELINE_REQUESTS
    conversion_rate = trips / requests if requests > 0 else 0.0
    fleet_utilization = trips / fleet_capacity if fleet_capacity > 0 else 0.0
    owner_share_of_rev = owner_earnings / gross_revenue if gross_revenue > 0 else 0.0

    return {
        "surge_multiplier": surge,
        "effective_price_per_mile": effective_price,
        "effective_fare": effective_fare,
        "total_requests": requests,
        "demand_after_price": demand_after_price,
        "trips_fulfilled": trips,
        "conversion_rate": conversion_rate,
        "fleet_utilization": fleet_utilization,
        "gross_revenue": gross_revenue,
        "energy_cost": energy_cost,
        "owner_earnings": owner_earnings,
        "platform_margin": platform_margin,
        "owner_share_of_revenue": owner_share_of_rev,
        "owner_health_ok": owner_share_of_rev >= HEALTHY_OWNER_SHARE
        and gross_revenue > 0,
    }


def simulate_scenario(scn: Scenario) -> Dict:
    """Run the full simulation for one scenario (surge auto-chosen)."""
    surge = choose_surge_multiplier(
        scn.demand_index, scn.fleet_availability, scn.surge_min, scn.surge_max
    )
    out = {"name": scn.name}
    out.update(_financials(scn, surge))
    return out


def simulate_many(scenarios: List[Scenario]) -> List[Dict]:
    return [simulate_scenario(s) for s in scenarios]


# ---------------------------------------------------------------------------
# Sensitivity curve (surge sweep)
# ---------------------------------------------------------------------------

def surge_sensitivity_curve(scn: Scenario, steps: int = 30) -> Dict[str, List[float]]:
    """Sweep surge across [min, max] and report conversion / revenue / margin."""
    surges = np.linspace(scn.surge_min, scn.surge_max, steps)
    out = {"surge": [], "effective_price_per_mile": [], "conversion_rate": [],
           "gross_revenue": [], "platform_margin": []}
    for s in surges:
        f = _financials(scn, float(s))
        out["surge"].append(float(s))
        out["effective_price_per_mile"].append(f["effective_price_per_mile"])
        out["conversion_rate"].append(f["conversion_rate"])
        out["gross_revenue"].append(f["gross_revenue"])
        out["platform_margin"].append(f["platform_margin"])
    return out


# ---------------------------------------------------------------------------
# Margin heatmap grid (demand index x fleet availability)
# ---------------------------------------------------------------------------

def margin_heatmap_grid(
    scn: Scenario, demand_steps: int = 12, fleet_steps: int = 12
) -> Dict:
    """2D grid of platform margin across demand_index (y) vs fleet availability
    (x). Surge is re-optimized per cell so the surface reflects the full dynamic
    response."""
    demand_axis = np.linspace(0.5, 2.0, demand_steps)
    fleet_axis = np.linspace(0.0, 100.0, fleet_steps)
    matrix = np.zeros((demand_steps, fleet_steps))
    for i, d in enumerate(demand_axis):
        for j, fl in enumerate(fleet_axis):
            tmp = Scenario(**{**scn.to_dict(), "demand_index": float(d),
                              "fleet_availability": float(fl)})
            surge = choose_surge_multiplier(d, fl, scn.surge_min, scn.surge_max)
            matrix[i, j] = _financials(tmp, surge)["platform_margin"]
    return {
        "demand_axis": demand_axis.tolist(),
        "fleet_axis": fleet_axis.tolist(),
        "margin_matrix": matrix.tolist(),
    }


# ---------------------------------------------------------------------------
# Price optimization
# ---------------------------------------------------------------------------

def optimize_surge(
    scn: Scenario, objective: str = "platform_margin", steps: int = 200
) -> Dict:
    """
    Find the surge multiplier in [surge_min, surge_max] that maximizes the chosen
    objective ("platform_margin" or "gross_revenue").

    We use a dense grid scan followed by a 3-point parabolic refinement around the
    best grid point. This is exact enough for the smooth single-peaked objective
    here and keeps us numpy-only (no scipy) for a lean serverless bundle.
    """
    if objective not in ("platform_margin", "gross_revenue"):
        objective = "platform_margin"

    grid = np.linspace(scn.surge_min, scn.surge_max, steps)
    values = np.array([_financials(scn, float(s))[objective] for s in grid])
    k = int(np.argmax(values))

    best_surge = float(grid[k])
    # Parabolic refinement using neighbors (vertex of the fitted parabola).
    if 0 < k < len(grid) - 1:
        x0, x1, x2 = grid[k - 1], grid[k], grid[k + 1]
        y0, y1, y2 = values[k - 1], values[k], values[k + 1]
        denom = (y0 - 2 * y1 + y2)
        if denom != 0:
            # Vertex of the parabola through the 3 equally-spaced points.
            h = x1 - x0
            vertex = x1 + 0.5 * h * (y0 - y2) / denom
            best_surge = float(np.clip(vertex, scn.surge_min, scn.surge_max))

    best = {"name": scn.name, "objective": objective}
    best.update(_financials(scn, best_surge))

    # Also report what the rule-based auto-surge would have chosen, for contrast.
    auto_surge = choose_surge_multiplier(
        scn.demand_index, scn.fleet_availability, scn.surge_min, scn.surge_max
    )
    auto = _financials(scn, auto_surge)

    return {
        "optimal": best,
        "auto": {"name": scn.name, **auto},
        "uplift_vs_auto": best[objective] - auto[objective],
        "curve": {
            "surge": grid.tolist(),
            "objective_value": values.tolist(),
        },
    }


# ---------------------------------------------------------------------------
# Monte Carlo risk simulation
# ---------------------------------------------------------------------------

def monte_carlo(
    scn: Scenario,
    runs: int = 10000,
    elasticity_sigma: float = 0.20,
    demand_sigma: float = 0.15,
    energy_sigma: float = 0.15,
    seed: Optional[int] = 42,
) -> Dict:
    """
    Propagate input uncertainty through the model. We treat elasticity, demand
    index, and energy cost as random variables and run `runs` vectorized
    simulations, returning the distribution of platform margin and revenue.

    Real pricing teams ship ranges, not point estimates — this quantifies the
    downside risk (e.g. probability of negative margin) of a pricing decision.
    """
    rng = np.random.default_rng(seed)

    # Sample inputs. Elasticity stays negative; demand/energy stay positive.
    elasticity = scn.elasticity * rng.normal(1.0, elasticity_sigma, runs)
    elasticity = np.minimum(elasticity, -0.01)
    demand_index = np.clip(scn.demand_index * rng.normal(1.0, demand_sigma, runs),
                           0.1, 3.0)
    energy_cpm = np.clip(scn.energy_cost_per_mile * rng.normal(1.0, energy_sigma, runs),
                         0.0, None)

    # Surge depends on demand_index (vectorized rule via piecewise logic).
    fleet_frac = scn.fleet_availability / 100.0
    demand_pressure = np.clip((demand_index - 0.8) / 0.4, 0.0, 1.0)
    fleet_scarcity = np.clip((0.80 - fleet_frac) / 0.20, 0.0, 1.0)
    stress = 0.5 * demand_pressure + 0.5 * fleet_scarcity
    surge = scn.surge_min + stress * (scn.surge_max - scn.surge_min)
    # Apply the hard-rule extremes.
    surge = np.where((demand_index > 1.2) & (fleet_frac < 0.60), scn.surge_max, surge)
    surge = np.where((demand_index < 0.8) | (fleet_frac > 0.80), scn.surge_min, surge)

    effective_price = scn.base_price_per_mile * surge
    effective_fare = effective_price * scn.avg_trip_miles

    requests = (BASELINE_REQUESTS * demand_index
                * TIME_SLOT_DEMAND_FACTOR.get(scn.time_slot, 1.0)
                * ZONE_DEMAND_FACTOR.get(scn.zone_type, 1.0))
    pct_change = (effective_price - scn.base_price_per_mile) / scn.base_price_per_mile
    demand_after = np.maximum(requests * (1.0 + elasticity * pct_change), 0.0)

    fleet_capacity = fleet_frac * BASELINE_REQUESTS
    trips = np.maximum(np.minimum(demand_after, fleet_capacity), 0.0)

    gross_revenue = effective_fare * trips
    energy_cost = trips * scn.avg_trip_miles * energy_cpm
    owner_earnings = gross_revenue * scn.owner_share
    margin = gross_revenue - owner_earnings - energy_cost - scn.fixed_cost_per_trip * trips

    def pctiles(arr):
        p10, p50, p90 = np.percentile(arr, [10, 50, 90])
        return {"p10": float(p10), "p50": float(p50), "p90": float(p90),
                "mean": float(np.mean(arr)), "std": float(np.std(arr))}

    # Histogram of margin for plotting.
    counts, edges = np.histogram(margin, bins=30)

    return {
        "name": scn.name,
        "runs": runs,
        "platform_margin": pctiles(margin),
        "gross_revenue": pctiles(gross_revenue),
        "prob_negative_margin": float(np.mean(margin < 0)),
        "margin_histogram": {
            "counts": counts.tolist(),
            "bin_edges": edges.tolist(),
        },
    }


# ---------------------------------------------------------------------------
# Elasticity calibration from historical data (OLS, numpy only)
# ---------------------------------------------------------------------------

def calibrate_elasticity(rows: List[Dict]) -> Dict:
    """
    Estimate price elasticity of demand from historical rows by regressing
    ln(quantity) on ln(price): the slope IS the elasticity (constant-elasticity
    model). Returns a pooled estimate plus per-zone estimates and fit quality.

    Each row needs: zone, avg_fare (price), trips (quantity). We use completed
    trips (trips * conversion) when conversion is present, else raw trips.
    """
    def fit(prices, quantities):
        prices = np.asarray(prices, dtype=float)
        quantities = np.asarray(quantities, dtype=float)
        mask = (prices > 0) & (quantities > 0)
        prices, quantities = prices[mask], quantities[mask]
        if len(prices) < 3:
            return None
        x = np.log(prices)
        y = np.log(quantities)
        # OLS slope/intercept via least squares.
        A = np.vstack([x, np.ones_like(x)]).T
        (slope, intercept), *_ = np.linalg.lstsq(A, y, rcond=None)
        # R^2.
        y_hat = slope * x + intercept
        ss_res = float(np.sum((y - y_hat) ** 2))
        ss_tot = float(np.sum((y - np.mean(y)) ** 2))
        r2 = 1.0 - ss_res / ss_tot if ss_tot > 0 else 0.0
        return {"elasticity": float(slope), "intercept": float(intercept),
                "r_squared": float(r2), "n": int(len(prices))}

    def qty(r):
        conv = r.get("conversion_rate")
        trips = float(r.get("trips", 0))
        return trips * float(conv) if conv is not None else trips

    pooled = fit([r["avg_fare"] for r in rows], [qty(r) for r in rows])

    per_zone = {}
    zones = sorted({r.get("zone") for r in rows if r.get("zone")})
    for z in zones:
        zr = [r for r in rows if r.get("zone") == z]
        res = fit([r["avg_fare"] for r in zr], [qty(r) for r in zr])
        if res:
            per_zone[z] = res

    return {"pooled": pooled, "per_zone": per_zone}


# ---------------------------------------------------------------------------
# Best-scenario helper (table highlighting)
# ---------------------------------------------------------------------------

def best_scenario_per_metric(results: List[Dict]) -> Dict[str, str]:
    """For each 'higher is better' metric, return the winning scenario name."""
    metrics = ["effective_fare", "trips_fulfilled", "conversion_rate",
               "fleet_utilization", "gross_revenue", "owner_earnings",
               "platform_margin"]
    winners: Dict[str, str] = {}
    if not results:
        return winners
    for m in metrics:
        winners[m] = max(results, key=lambda r: r[m])["name"]
    return winners
