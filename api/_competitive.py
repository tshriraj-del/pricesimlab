"""
_competitive.py — Competitive market dynamics engine.

Models multi-platform competition in a single city using:
1. Multinomial logit choice model — riders pick platforms based on utility
   (price, wait time, quality, brand, subscription status)
2. Best-response dynamics — each platform optimizes surge given competitors' prices
3. Nash equilibrium convergence — iterate until no platform wants to deviate

Also models subscription tiers and regulatory scenario impacts.
numpy-only, no scipy.
"""

from dataclasses import dataclass, asdict
from typing import Dict, List, Optional

import numpy as np

from _platforms import PLATFORMS, CITIES, apply_city_to_platform


# ---------------------------------------------------------------------------
# Subscription tiers
# ---------------------------------------------------------------------------

@dataclass
class SubscriptionTier:
    id: str
    name: str
    platform_id: str
    monthly_price: float
    fare_discount: float         # 0.05 = 5% off fares
    priority_matching: bool
    adoption_rate: float         # fraction of riders who subscribe
    avg_trips_per_month: float

    def to_dict(self) -> Dict:
        return asdict(self)


SUBSCRIPTIONS: Dict[str, SubscriptionTier] = {
    "uber_one": SubscriptionTier(
        id="uber_one", name="Uber One", platform_id="uber",
        monthly_price=9.99, fare_discount=0.05,
        priority_matching=True, adoption_rate=0.15, avg_trips_per_month=12.0,
    ),
    "lyft_pink": SubscriptionTier(
        id="lyft_pink", name="Lyft Pink", platform_id="lyft",
        monthly_price=9.99, fare_discount=0.05,
        priority_matching=True, adoption_rate=0.10, avg_trips_per_month=10.0,
    ),
    "waymo_one": SubscriptionTier(
        id="waymo_one", name="Waymo One", platform_id="waymo",
        monthly_price=14.99, fare_discount=0.10,
        priority_matching=True, adoption_rate=0.08, avg_trips_per_month=8.0,
    ),
    "tesla_plus": SubscriptionTier(
        id="tesla_plus", name="Tesla Network+", platform_id="tesla",
        monthly_price=7.99, fare_discount=0.08,
        priority_matching=False, adoption_rate=0.05, avg_trips_per_month=6.0,
    ),
}

_SUB_BY_PLATFORM: Dict[str, SubscriptionTier] = {
    s.platform_id: s for s in SUBSCRIPTIONS.values()
}


# ---------------------------------------------------------------------------
# Regulatory scenarios
# ---------------------------------------------------------------------------

@dataclass
class RegulatoryScenario:
    id: str
    name: str
    description: str
    surge_cap: float              # 0 = no cap
    price_floor_per_mile: float   # 0 = no floor
    min_driver_hourly: float      # 0 = no minimum
    congestion_surcharge: float   # $/trip
    av_permitted: bool
    data_sharing_required: bool

    def to_dict(self) -> Dict:
        return asdict(self)


REGULATIONS: Dict[str, RegulatoryScenario] = {
    "free_market": RegulatoryScenario(
        id="free_market", name="Free Market",
        description="No caps, no min pay, AVs permitted. Texas-style deregulation.",
        surge_cap=0, price_floor_per_mile=0, min_driver_hourly=0,
        congestion_surcharge=0, av_permitted=True, data_sharing_required=False,
    ),
    "nyc_tlc": RegulatoryScenario(
        id="nyc_tlc", name="NYC TLC",
        description="2× surge cap, $1.50 congestion surcharge, ~$28/hr min driver pay. No AVs yet.",
        surge_cap=2.0, price_floor_per_mile=0, min_driver_hourly=28.0,
        congestion_surcharge=1.50, av_permitted=False, data_sharing_required=True,
    ),
    "ca_cpuc": RegulatoryScenario(
        id="ca_cpuc", name="CA CPUC",
        description="$0.80/mi price floor, $30/hr min driver pay, AV permits required.",
        surge_cap=0, price_floor_per_mile=0.80, min_driver_hourly=30.0,
        congestion_surcharge=0, av_permitted=True, data_sharing_required=True,
    ),
    "eu_directive": RegulatoryScenario(
        id="eu_directive", name="EU Model",
        description="1.5× surge cap, $1.00/mi price floor, platform-worker rules. No AVs.",
        surge_cap=1.5, price_floor_per_mile=1.00, min_driver_hourly=18.0,
        congestion_surcharge=0.50, av_permitted=False, data_sharing_required=True,
    ),
}


# ---------------------------------------------------------------------------
# Utility coefficients (multinomial logit)
# ---------------------------------------------------------------------------

BETA_PRICE = -0.35
BETA_WAIT  = -0.15
BETA_AV    =  0.10
BETA_SUB   =  0.20

BRAND_PREMIUM: Dict[str, float] = {
    "uber":  0.30,
    "lyft":  0.15,
    "waymo": 0.20,
    "tesla": 0.25,
}

BASE_WAIT: Dict[str, float] = {
    "uber":  4.0,
    "lyft":  5.0,
    "waymo": 7.0,
    "tesla": 8.0,
}

BASE_MARKET_DEMAND = 10_000


# ---------------------------------------------------------------------------
# Core: market share computation
# ---------------------------------------------------------------------------

def _platform_utility(
    price_per_mile: float,
    wait_min: float,
    is_av: bool,
    brand: float,
    has_sub: bool,
    sub_discount: float,
) -> float:
    eff_price = price_per_mile * (1 - sub_discount) if has_sub else price_per_mile
    return (
        BETA_PRICE * eff_price
        + BETA_WAIT * wait_min
        + BETA_AV * (1.0 if is_av else 0.0)
        + brand
        + BETA_SUB * (1.0 if has_sub else 0.0)
    )


def compute_market_shares(
    prices: Dict[str, float],
    city_id: str,
    regulation: Optional[RegulatoryScenario] = None,
) -> Dict[str, Dict]:
    """Multinomial logit market share + economics for each active platform."""
    city = CITIES.get(city_id)
    if not city:
        return {}

    total_demand = BASE_MARKET_DEMAND * city.demand_multiplier

    utilities: Dict[str, float] = {}
    for pid, price in prices.items():
        plat = PLATFORMS.get(pid)
        if not plat:
            continue
        if regulation and not regulation.av_permitted and not plat.has_driver:
            continue

        eff_price = price
        if regulation and regulation.price_floor_per_mile > 0:
            eff_price = max(price, regulation.price_floor_per_mile)

        wait = BASE_WAIT.get(pid, 6.0)
        brand = BRAND_PREMIUM.get(pid, 0.0)
        sub = _SUB_BY_PLATFORM.get(pid)
        adopt = sub.adoption_rate if sub else 0.0
        disc = sub.fare_discount if sub else 0.0

        u_sub = _platform_utility(eff_price, wait, not plat.has_driver, brand, True, disc)
        u_no  = _platform_utility(eff_price, wait, not plat.has_driver, brand, False, 0.0)
        utilities[pid] = adopt * u_sub + (1 - adopt) * u_no

    if not utilities:
        return {}

    max_u = max(utilities.values())
    exp_u = {pid: np.exp(u - max_u) for pid, u in utilities.items()}
    denom = sum(exp_u.values())
    shares = {pid: float(exp_u[pid] / denom) for pid in exp_u}

    results: Dict[str, Dict] = {}
    for pid, share in shares.items():
        plat = PLATFORMS[pid]
        overrides = apply_city_to_platform(pid, city_id)
        price = prices[pid]
        avg_miles = overrides.get("avg_trip_miles", plat.avg_trip_miles)

        trips = total_demand * share
        fare = price * avg_miles
        revenue = fare * trips
        energy = trips * avg_miles * overrides.get("energy_cost_per_mile", plat.energy_cost_per_mile)
        owner_pay = revenue * plat.owner_share
        fixed = overrides.get("fixed_cost_per_trip", plat.fixed_cost_per_trip) * trips

        congestion = 0.0
        if regulation and regulation.congestion_surcharge > 0:
            congestion = regulation.congestion_surcharge * trips

        driver_adj = 0.0
        if regulation and regulation.min_driver_hourly > 0 and plat.has_driver:
            min_pay_per_trip = regulation.min_driver_hourly / 4.0
            actual_pay = (revenue * plat.owner_share) / max(trips, 1)
            if actual_pay < min_pay_per_trip:
                driver_adj = (min_pay_per_trip - actual_pay) * trips

        margin = revenue - owner_pay - energy - fixed - congestion - driver_adj

        sub = _SUB_BY_PLATFORM.get(pid)
        sub_rev = 0.0
        if sub:
            n_subs = total_demand * sub.adoption_rate / sub.avg_trips_per_month
            sub_rev = n_subs * sub.monthly_price

        results[pid] = {
            "platform_id": pid,
            "platform_name": plat.name,
            "market_share": round(share, 4),
            "utility": round(utilities[pid], 4),
            "price_per_mile": round(price, 3),
            "trips": round(trips, 0),
            "revenue": round(revenue, 0),
            "margin": round(margin, 0),
            "subscription_revenue": round(sub_rev, 0),
            "total_margin": round(margin + sub_rev, 0),
            "congestion_cost": round(congestion, 0),
            "driver_cost_adj": round(driver_adj, 0),
        }

    return results


# ---------------------------------------------------------------------------
# Nash equilibrium via best-response dynamics
# ---------------------------------------------------------------------------

def find_equilibrium(
    city_id: str,
    regulation_id: str = "free_market",
    max_iter: int = 15,
    tol: float = 0.01,
) -> Dict:
    city = CITIES.get(city_id)
    if not city:
        return {"error": "Unknown city"}

    regulation = REGULATIONS.get(regulation_id)

    surge_info: Dict[str, Dict] = {}
    current: Dict[str, float] = {}

    for pid, plat in PLATFORMS.items():
        if regulation and not regulation.av_permitted and not plat.has_driver:
            continue
        overrides = apply_city_to_platform(pid, city_id)
        base = overrides.get("base_price_per_mile", plat.base_price_per_mile)
        s_max = overrides.get("surge_max", plat.surge_max)
        if regulation and regulation.surge_cap > 0:
            s_max = min(s_max, regulation.surge_cap)
        surge_info[pid] = {"base": base, "min": plat.surge_min, "max": s_max}
        current[pid] = base

    history: List[Dict] = []

    for it in range(max_iter):
        shares = compute_market_shares(current, city_id, regulation)
        history.append({
            "iteration": it,
            "prices": {pid: round(p, 3) for pid, p in current.items()},
            "shares": {pid: shares[pid]["market_share"] for pid in shares},
            "margins": {pid: shares[pid]["total_margin"] for pid in shares},
        })

        new_prices: Dict[str, float] = {}
        for pid in current:
            si = surge_info[pid]
            best_price = current[pid]
            best_margin = -1e18

            for surge in np.linspace(si["min"], si["max"], 30):
                test = {**current, pid: si["base"] * float(surge)}
                test_s = compute_market_shares(test, city_id, regulation)
                if pid in test_s and test_s[pid]["total_margin"] > best_margin:
                    best_margin = test_s[pid]["total_margin"]
                    best_price = si["base"] * float(surge)

            new_prices[pid] = best_price

        max_chg = max(
            abs(new_prices[p] - current[p]) / max(current[p], 0.01)
            for p in current
        )
        current = new_prices
        if max_chg < tol:
            break

    final = compute_market_shares(current, city_id, regulation)
    initial_prices = {pid: surge_info[pid]["base"] for pid in current}
    initial = compute_market_shares(initial_prices, city_id, regulation)

    return {
        "city": city.to_dict(),
        "regulation": regulation.to_dict() if regulation else None,
        "converged": max_chg < tol if history else True,
        "iterations": len(history),
        "equilibrium": {
            pid: {
                **final[pid],
                "surge_at_eq": round(current[pid] / surge_info[pid]["base"], 2),
            }
            for pid in final
        },
        "initial": initial,
        "history": history,
    }


# ---------------------------------------------------------------------------
# Regulatory impact across all scenarios
# ---------------------------------------------------------------------------

def regulatory_impact(city_id: str) -> Dict:
    city = CITIES.get(city_id)
    if not city:
        return {"error": "Unknown city"}

    scenarios: Dict[str, Dict] = {}
    for reg_id, reg in REGULATIONS.items():
        eq = find_equilibrium(city_id, reg_id, max_iter=10)
        scenarios[reg_id] = {
            "regulation": reg.to_dict(),
            "platforms": eq.get("equilibrium", {}),
            "converged": eq.get("converged", False),
            "iterations": eq.get("iterations", 0),
        }

    return {"city": city.to_dict(), "scenarios": scenarios}


# ---------------------------------------------------------------------------
# Subscription impact analysis
# ---------------------------------------------------------------------------

def subscription_analysis(city_id: str, platform_id: str) -> Dict:
    """Break-even and LTV analysis for a platform's subscription tier."""
    plat = PLATFORMS.get(platform_id)
    city = CITIES.get(city_id)
    sub = _SUB_BY_PLATFORM.get(platform_id)
    if not plat or not city or not sub:
        return {"error": "Unknown platform, city, or no subscription tier"}

    overrides = apply_city_to_platform(platform_id, city_id)
    base_price = overrides.get("base_price_per_mile", plat.base_price_per_mile)
    avg_miles = overrides.get("avg_trip_miles", plat.avg_trip_miles)
    avg_fare = base_price * avg_miles

    discount_per_trip = avg_fare * sub.fare_discount
    monthly_sub_rev = sub.monthly_price
    breakeven_trips = monthly_sub_rev / discount_per_trip if discount_per_trip > 0 else 0

    churn_rates = [0.05, 0.10, 0.15, 0.20]
    ltv_table = []
    for churn in churn_rates:
        avg_months = 1.0 / churn if churn > 0 else 120
        total_sub_rev = monthly_sub_rev * avg_months
        total_discount = discount_per_trip * sub.avg_trips_per_month * avg_months
        net_ltv = total_sub_rev - total_discount
        ltv_table.append({
            "monthly_churn": churn,
            "avg_lifetime_months": round(avg_months, 1),
            "total_sub_revenue": round(total_sub_rev, 0),
            "total_discount_cost": round(total_discount, 0),
            "net_ltv": round(net_ltv, 0),
        })

    trip_range = list(range(2, 25, 2))
    roi_by_trips = []
    for n_trips in trip_range:
        rider_savings = discount_per_trip * n_trips
        roi = (rider_savings - monthly_sub_rev) / monthly_sub_rev if monthly_sub_rev > 0 else 0
        roi_by_trips.append({
            "trips_per_month": n_trips,
            "rider_savings": round(rider_savings, 2),
            "rider_roi": round(roi, 3),
            "platform_net": round(monthly_sub_rev - rider_savings, 2),
        })

    return {
        "platform": plat.to_dict(),
        "city": city.to_dict(),
        "subscription": sub.to_dict(),
        "avg_fare": round(avg_fare, 2),
        "discount_per_trip": round(discount_per_trip, 2),
        "breakeven_trips": round(breakeven_trips, 1),
        "ltv_analysis": ltv_table,
        "trip_roi": roi_by_trips,
    }
