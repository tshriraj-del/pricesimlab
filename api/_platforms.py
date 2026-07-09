"""
_platforms.py — Platform and city economics for multi-market pricing simulation.

Real-world pricing data sourced from public reports (Q1/Q2 2026):
  - Tesla: $0.75/mi Dallas, ~70-80% owner rev share (Musk 2019 Autonomy Day)
  - Uber:  ~$1.50-2.50/mi varies by city, ~75% driver take rate
  - Waymo: $1.66/mi SF, $2.50/mi LA, no driver split (fleet-owned)
  - Lyft:  ~$1.40-2.20/mi, ~75% driver take rate, similar to Uber
"""

from dataclasses import dataclass, asdict
from typing import Dict, List


@dataclass
class PlatformProfile:
    """Economics template for a ride-hailing platform."""
    id: str
    name: str
    base_price_per_mile: float
    avg_trip_miles: float
    energy_cost_per_mile: float
    owner_share: float
    fixed_cost_per_trip: float
    surge_min: float
    surge_max: float
    elasticity: float
    supply_model: str  # "fleet_owner" | "gig_driver" | "company_fleet"
    has_driver: bool

    def to_dict(self) -> Dict:
        return asdict(self)


@dataclass
class CityProfile:
    """City-level overrides that modify a platform's base economics."""
    id: str
    name: str
    state: str
    base_price_multiplier: float
    demand_multiplier: float
    avg_trip_miles: float
    energy_cost_per_mile: float
    fixed_cost_per_trip: float
    surge_cap: float  # regulatory max surge (0 = no cap)
    regulation_notes: str

    def to_dict(self) -> Dict:
        return asdict(self)


PLATFORMS: Dict[str, PlatformProfile] = {
    "tesla": PlatformProfile(
        id="tesla",
        name="Tesla Robotaxi",
        base_price_per_mile=0.75,
        avg_trip_miles=6.0,
        energy_cost_per_mile=0.04,
        owner_share=0.70,
        fixed_cost_per_trip=0.50,
        surge_min=1.0,
        surge_max=2.5,
        elasticity=-0.8,
        supply_model="fleet_owner",
        has_driver=False,
    ),
    "uber": PlatformProfile(
        id="uber",
        name="Uber",
        base_price_per_mile=1.80,
        avg_trip_miles=5.5,
        energy_cost_per_mile=0.12,
        owner_share=0.75,
        fixed_cost_per_trip=1.50,
        surge_min=1.0,
        surge_max=3.0,
        elasticity=-0.7,
        supply_model="gig_driver",
        has_driver=True,
    ),
    "waymo": PlatformProfile(
        id="waymo",
        name="Waymo",
        base_price_per_mile=1.66,
        avg_trip_miles=7.0,
        energy_cost_per_mile=0.08,
        owner_share=0.0,
        fixed_cost_per_trip=3.20,
        surge_min=1.0,
        surge_max=2.0,
        elasticity=-0.5,
        supply_model="company_fleet",
        has_driver=False,
    ),
    "lyft": PlatformProfile(
        id="lyft",
        name="Lyft",
        base_price_per_mile=1.60,
        avg_trip_miles=5.0,
        energy_cost_per_mile=0.11,
        owner_share=0.74,
        fixed_cost_per_trip=1.40,
        surge_min=1.0,
        surge_max=2.8,
        elasticity=-0.75,
        supply_model="gig_driver",
        has_driver=True,
    ),
}


CITIES: Dict[str, CityProfile] = {
    "austin": CityProfile(
        id="austin",
        name="Austin",
        state="TX",
        base_price_multiplier=0.85,
        demand_multiplier=1.0,
        avg_trip_miles=6.5,
        energy_cost_per_mile=0.04,
        fixed_cost_per_trip=0.80,
        surge_cap=0,
        regulation_notes="Tesla's launch city. No surge cap. AV-friendly regulation.",
    ),
    "sf": CityProfile(
        id="sf",
        name="San Francisco",
        state="CA",
        base_price_multiplier=1.20,
        demand_multiplier=1.3,
        avg_trip_miles=4.5,
        energy_cost_per_mile=0.06,
        fixed_cost_per_trip=1.80,
        surge_cap=0,
        regulation_notes="Waymo's primary market. CPUC AV permits required. High operating costs.",
    ),
    "dallas": CityProfile(
        id="dallas",
        name="Dallas",
        state="TX",
        base_price_multiplier=0.80,
        demand_multiplier=0.9,
        avg_trip_miles=7.0,
        energy_cost_per_mile=0.04,
        fixed_cost_per_trip=0.70,
        surge_cap=0,
        regulation_notes="Tesla robotaxi expansion market. Low cost of operations.",
    ),
    "la": CityProfile(
        id="la",
        name="Los Angeles",
        state="CA",
        base_price_multiplier=1.10,
        demand_multiplier=1.2,
        avg_trip_miles=8.0,
        energy_cost_per_mile=0.06,
        fixed_cost_per_trip=1.60,
        surge_cap=0,
        regulation_notes="Waymo active. Long avg trips. Heavy traffic increases time-based costs.",
    ),
    "nyc": CityProfile(
        id="nyc",
        name="New York City",
        state="NY",
        base_price_multiplier=1.40,
        demand_multiplier=1.5,
        avg_trip_miles=3.5,
        energy_cost_per_mile=0.07,
        fixed_cost_per_trip=2.50,
        surge_cap=2.0,
        regulation_notes="TLC regulated. Emergency surge cap at 2x. Congestion pricing zone. No AVs yet.",
    ),
    "miami": CityProfile(
        id="miami",
        name="Miami",
        state="FL",
        base_price_multiplier=0.95,
        demand_multiplier=1.1,
        avg_trip_miles=5.5,
        energy_cost_per_mile=0.05,
        fixed_cost_per_trip=1.00,
        surge_cap=0,
        regulation_notes="Tesla expansion market (July 2026). Tourism-driven demand spikes.",
    ),
}

VALID_PLATFORMS = list(PLATFORMS.keys())
VALID_CITIES = list(CITIES.keys())


def apply_city_to_platform(platform_id: str, city_id: str) -> Dict:
    """Merge a platform's base economics with city-level overrides.
    Returns a dict of Scenario-compatible field overrides."""
    plat = PLATFORMS.get(platform_id)
    city = CITIES.get(city_id)
    if not plat or not city:
        return {}

    effective_surge_max = plat.surge_max
    if city.surge_cap > 0:
        effective_surge_max = min(plat.surge_max, city.surge_cap)

    return {
        "base_price_per_mile": round(plat.base_price_per_mile * city.base_price_multiplier, 2),
        "avg_trip_miles": city.avg_trip_miles,
        "energy_cost_per_mile": city.energy_cost_per_mile,
        "fixed_cost_per_trip": city.fixed_cost_per_trip,
        "owner_share": plat.owner_share,
        "surge_min": plat.surge_min,
        "surge_max": effective_surge_max,
        "elasticity": plat.elasticity,
        "demand_index": city.demand_multiplier,
    }


def cross_platform_comparison(city_id: str) -> List[Dict]:
    """Generate scenario configs for all platforms in a given city."""
    results = []
    for pid, plat in PLATFORMS.items():
        overrides = apply_city_to_platform(pid, city_id)
        city = CITIES[city_id]
        results.append({
            "platform": plat.to_dict(),
            "city": city.to_dict(),
            "scenario_defaults": overrides,
        })
    return results
