"""
_geo.py — H3 hexagonal geospatial simulation engine.

Distributes demand and fleet across H3 resolution-8 hexes within a city,
computes per-hex surge with k-ring smoothing, and runs multi-step time-series
simulations with fleet repositioning.

Uses h3 + numpy only. No pandas/scipy.
"""

from dataclasses import dataclass
from typing import Dict, List, Tuple, Optional
import math

import h3
import numpy as np

from _platforms import CITIES, PLATFORMS, CityProfile


# ---------------------------------------------------------------------------
# City bounding boxes (lat/lng corners) for H3 hex generation
# ---------------------------------------------------------------------------

CITY_BOUNDS: Dict[str, List[Tuple[float, float]]] = {
    "austin":  [(30.15, -97.90), (30.50, -97.90), (30.50, -97.60), (30.15, -97.60)],
    "sf":      [(37.70, -122.52), (37.82, -122.52), (37.82, -122.35), (37.70, -122.35)],
    "dallas":  [(32.65, -96.95), (32.95, -96.95), (32.95, -96.65), (32.65, -96.65)],
    "la":      [(33.90, -118.50), (34.15, -118.50), (34.15, -118.15), (33.90, -118.15)],
    "nyc":     [(40.55, -74.05), (40.90, -74.05), (40.90, -73.75), (40.55, -73.75)],
    "miami":   [(25.70, -80.35), (25.90, -80.35), (25.90, -80.15), (25.70, -80.15)],
}

# Demand hotspot centers (lat, lng, weight) per city — where demand concentrates
CITY_HOTSPOTS: Dict[str, List[Tuple[float, float, float]]] = {
    "austin":  [(30.267, -97.743, 3.0), (30.198, -97.666, 1.5), (30.302, -97.739, 1.2)],
    "sf":      [(37.785, -122.409, 3.0), (37.787, -122.392, 2.5), (37.615, -122.390, 1.5)],
    "dallas":  [(32.780, -96.797, 3.0), (32.847, -96.852, 1.8), (32.899, -97.038, 1.2)],
    "la":      [(34.052, -118.244, 3.0), (33.943, -118.408, 2.0), (34.101, -118.326, 1.5)],
    "nyc":     [(40.758, -73.986, 3.5), (40.714, -74.006, 2.5), (40.768, -73.964, 1.8), (40.643, -73.782, 1.5)],
    "miami":   [(25.775, -80.193, 3.0), (25.791, -80.131, 2.0), (25.761, -80.244, 1.2)],
}

# Diurnal demand curve (24 hours, normalized)
HOUR_DEMAND = np.array([
    0.20, 0.12, 0.08, 0.06, 0.05, 0.10,  # 0-5  (late night / early morning)
    0.25, 0.60, 0.90, 0.80, 0.65, 0.55,  # 6-11 (morning commute peak)
    0.60, 0.55, 0.50, 0.55, 0.65, 0.85,  # 12-17 (afternoon)
    1.00, 0.95, 0.80, 0.60, 0.45, 0.30,  # 18-23 (evening peak, wind down)
])


@dataclass
class HexCell:
    """A single H3 hex with simulation state."""
    hex_id: str
    lat: float
    lng: float
    demand: float = 0.0
    fleet: float = 0.0
    surge: float = 1.0
    trips: float = 0.0
    revenue: float = 0.0
    margin: float = 0.0


class CityGrid:
    """H3 hex grid for a city with demand/fleet distribution."""

    def __init__(self, city_id: str, resolution: int = 8):
        self.city_id = city_id
        self.resolution = resolution

        bounds = CITY_BOUNDS.get(city_id)
        if not bounds:
            raise ValueError(f"Unknown city: {city_id}")

        polygon = h3.LatLngPoly(bounds)
        self.hex_ids = sorted(h3.geo_to_cells(polygon, resolution))
        self.n_hexes = len(self.hex_ids)

        self.centers = np.array([h3.cell_to_latlng(h) for h in self.hex_ids])
        self.lats = self.centers[:, 0]
        self.lngs = self.centers[:, 1]

        self._hotspot_weights = self._compute_hotspot_weights(city_id)

        self._neighbor_map = self._build_neighbor_map()

    def _compute_hotspot_weights(self, city_id: str) -> np.ndarray:
        """Weight each hex by proximity to demand hotspots (gaussian decay)."""
        hotspots = CITY_HOTSPOTS.get(city_id, [])
        if not hotspots:
            return np.ones(self.n_hexes)

        weights = np.zeros(self.n_hexes)
        for hs_lat, hs_lng, hs_weight in hotspots:
            dist_km = self._haversine_vec(self.lats, self.lngs, hs_lat, hs_lng)
            weights += hs_weight * np.exp(-0.5 * (dist_km / 3.0) ** 2)

        weights = np.maximum(weights, 0.05)
        return weights / weights.sum()

    def _build_neighbor_map(self) -> Dict[int, List[int]]:
        """Map hex index -> list of neighbor indices (k=1 ring)."""
        hex_to_idx = {h: i for i, h in enumerate(self.hex_ids)}
        neighbors = {}
        for i, hex_id in enumerate(self.hex_ids):
            ring = h3.grid_disk(hex_id, 1)
            neighbors[i] = [hex_to_idx[n] for n in ring if n in hex_to_idx]
        return neighbors

    @staticmethod
    def _haversine_vec(lats: np.ndarray, lngs: np.ndarray,
                       lat2: float, lng2: float) -> np.ndarray:
        """Vectorized haversine distance in km."""
        R = 6371.0
        dlat = np.radians(lats - lat2)
        dlng = np.radians(lngs - lng2)
        a = np.sin(dlat / 2) ** 2 + np.cos(np.radians(lats)) * np.cos(math.radians(lat2)) * np.sin(dlng / 2) ** 2
        return R * 2 * np.arcsin(np.sqrt(a))

    def distribute_demand(self, total_demand: float, hour: int = 9,
                          noise_sigma: float = 0.15,
                          rng: Optional[np.random.Generator] = None) -> np.ndarray:
        """Allocate total demand across hexes weighted by hotspots + diurnal curve + noise."""
        if rng is None:
            rng = np.random.default_rng(42)

        hour_factor = float(HOUR_DEMAND[hour % 24])
        scaled_total = total_demand * hour_factor

        noise = rng.normal(1.0, noise_sigma, self.n_hexes)
        noise = np.maximum(noise, 0.1)
        weights = self._hotspot_weights * noise
        weights /= weights.sum()

        return scaled_total * weights

    def distribute_fleet(self, total_fleet: float,
                         demand: Optional[np.ndarray] = None,
                         repositioning_strength: float = 0.3,
                         rng: Optional[np.random.Generator] = None) -> np.ndarray:
        """Distribute fleet across hexes. Partially follows demand, partially uniform."""
        if rng is None:
            rng = np.random.default_rng(42)

        uniform = np.ones(self.n_hexes) / self.n_hexes

        if demand is not None and demand.sum() > 0:
            demand_weights = demand / demand.sum()
        else:
            demand_weights = self._hotspot_weights

        blended = (1 - repositioning_strength) * uniform + repositioning_strength * demand_weights
        noise = rng.normal(1.0, 0.1, self.n_hexes)
        noise = np.maximum(noise, 0.1)
        blended = blended * noise
        blended /= blended.sum()

        return total_fleet * blended

    def compute_surge(self, demand: np.ndarray, fleet: np.ndarray,
                      surge_min: float = 1.0, surge_max: float = 3.0) -> np.ndarray:
        """Per-hex surge from local supply/demand ratio."""
        safe_fleet = np.maximum(fleet, 0.01)
        ratio = demand / safe_fleet

        # ratio < 0.5 → min surge, ratio > 2.0 → max surge, linear between
        t = np.clip((ratio - 0.5) / 1.5, 0.0, 1.0)
        return surge_min + t * (surge_max - surge_min)

    def smooth_surge(self, surge: np.ndarray, k: int = 1,
                     self_weight: float = 0.6) -> np.ndarray:
        """K-ring weighted average to prevent sharp hex boundaries."""
        smoothed = np.copy(surge)
        for i in range(self.n_hexes):
            neighbors = self._neighbor_map.get(i, [i])
            neighbor_vals = surge[neighbors]
            # Self gets more weight than neighbors
            if len(neighbors) > 1:
                others = [n for n in neighbors if n != i]
                if others:
                    neighbor_avg = np.mean(surge[others])
                    smoothed[i] = self_weight * surge[i] + (1 - self_weight) * neighbor_avg
        return smoothed

    def reposition_fleet(self, fleet: np.ndarray, demand: np.ndarray,
                         strength: float = 0.15) -> np.ndarray:
        """Move fleet toward high-demand hexes between time steps."""
        if demand.sum() == 0:
            return fleet

        demand_share = demand / demand.sum()
        fleet_share = fleet / max(fleet.sum(), 1)

        gap = demand_share - fleet_share
        adjustment = strength * gap * fleet.sum()

        new_fleet = fleet + adjustment
        new_fleet = np.maximum(new_fleet, 0)
        new_fleet *= fleet.sum() / max(new_fleet.sum(), 1)
        return new_fleet

    def hex_boundaries(self) -> List[List[Tuple[float, float]]]:
        """Get polygon boundaries for all hexes (for GeoJSON export)."""
        return [list(h3.cell_to_boundary(h)) for h in self.hex_ids]


# ---------------------------------------------------------------------------
# Simulation functions
# ---------------------------------------------------------------------------

def simulate_city_snapshot(
    city_id: str,
    platform_id: str,
    hour: int = 9,
    total_demand: float = 5000,
    total_fleet: float = 3000,
    seed: int = 42,
) -> Dict:
    """Single-hour simulation of a platform in a city. Returns per-hex results."""
    from _platforms import PLATFORMS, CITIES, apply_city_to_platform

    grid = CityGrid(city_id)
    plat = PLATFORMS.get(platform_id)
    city = CITIES.get(city_id)
    if not plat or not city:
        return {"error": "Unknown platform or city"}

    overrides = apply_city_to_platform(platform_id, city_id)
    rng = np.random.default_rng(seed)

    demand = grid.distribute_demand(total_demand, hour=hour, rng=rng)
    fleet = grid.distribute_fleet(total_fleet, demand=demand,
                                  repositioning_strength=0.3, rng=rng)

    surge_max = overrides.get("surge_max", plat.surge_max)
    surge_min = overrides.get("surge_min", plat.surge_min)
    raw_surge = grid.compute_surge(demand, fleet, surge_min, surge_max)
    surge = grid.smooth_surge(raw_surge)

    base_price = overrides.get("base_price_per_mile", plat.base_price_per_mile)
    avg_miles = overrides.get("avg_trip_miles", city.avg_trip_miles)
    elasticity = overrides.get("elasticity", plat.elasticity)
    energy_cpm = overrides.get("energy_cost_per_mile", city.energy_cost_per_mile)
    owner_share = overrides.get("owner_share", plat.owner_share)
    fixed_cost = overrides.get("fixed_cost_per_trip", city.fixed_cost_per_trip)

    eff_price = base_price * surge
    eff_fare = eff_price * avg_miles
    pct_change = (eff_price - base_price) / base_price
    adj_demand = np.maximum(demand * (1 + elasticity * pct_change), 0)
    trips = np.minimum(adj_demand, fleet)

    revenue = eff_fare * trips
    energy = trips * avg_miles * energy_cpm
    owner_pay = revenue * owner_share
    margin = revenue - owner_pay - energy - fixed_cost * trips

    boundaries = grid.hex_boundaries()

    features = []
    for i in range(grid.n_hexes):
        coords = [[[lng, lat] for lat, lng in boundaries[i]]]
        coords[0].append(coords[0][0])

        features.append({
            "type": "Feature",
            "properties": {
                "hex_id": grid.hex_ids[i],
                "demand": round(float(demand[i]), 1),
                "fleet": round(float(fleet[i]), 1),
                "surge": round(float(surge[i]), 2),
                "trips": round(float(trips[i]), 1),
                "revenue": round(float(revenue[i]), 0),
                "margin": round(float(margin[i]), 0),
                "eff_fare": round(float(eff_fare[i]), 2),
            },
            "geometry": {
                "type": "Polygon",
                "coordinates": coords,
            },
        })

    return {
        "type": "FeatureCollection",
        "features": features,
        "summary": {
            "city": city_id,
            "platform": platform_id,
            "hour": hour,
            "total_demand": round(float(demand.sum()), 0),
            "total_fleet": round(float(fleet.sum()), 0),
            "total_trips": round(float(trips.sum()), 0),
            "total_revenue": round(float(revenue.sum()), 0),
            "total_margin": round(float(margin.sum()), 0),
            "avg_surge": round(float(surge.mean()), 2),
            "max_surge": round(float(surge.max()), 2),
            "n_hexes": grid.n_hexes,
        },
    }


def simulate_time_series(
    city_id: str,
    platform_id: str,
    start_hour: int = 6,
    n_hours: int = 18,
    total_demand: float = 5000,
    total_fleet: float = 3000,
    seed: int = 42,
) -> Dict:
    """Multi-hour simulation with fleet repositioning between steps."""
    from _platforms import PLATFORMS, CITIES, apply_city_to_platform

    grid = CityGrid(city_id)
    plat = PLATFORMS.get(platform_id)
    city = CITIES.get(city_id)
    if not plat or not city:
        return {"error": "Unknown platform or city"}

    overrides = apply_city_to_platform(platform_id, city_id)
    rng = np.random.default_rng(seed)

    surge_max = overrides.get("surge_max", plat.surge_max)
    surge_min = overrides.get("surge_min", plat.surge_min)
    base_price = overrides.get("base_price_per_mile", plat.base_price_per_mile)
    avg_miles = overrides.get("avg_trip_miles", city.avg_trip_miles)
    elasticity = overrides.get("elasticity", plat.elasticity)
    energy_cpm = overrides.get("energy_cost_per_mile", city.energy_cost_per_mile)
    owner_share = overrides.get("owner_share", plat.owner_share)
    fixed_cost = overrides.get("fixed_cost_per_trip", city.fixed_cost_per_trip)

    fleet = grid.distribute_fleet(total_fleet, rng=rng)
    hourly = []

    for step in range(n_hours):
        hour = (start_hour + step) % 24
        demand = grid.distribute_demand(total_demand, hour=hour, rng=rng)

        raw_surge = grid.compute_surge(demand, fleet, surge_min, surge_max)
        surge = grid.smooth_surge(raw_surge)

        eff_price = base_price * surge
        eff_fare = eff_price * avg_miles
        pct_change = (eff_price - base_price) / base_price
        adj_demand = np.maximum(demand * (1 + elasticity * pct_change), 0)
        trips = np.minimum(adj_demand, fleet)

        revenue = eff_fare * trips
        energy = trips * avg_miles * energy_cpm
        owner_pay = revenue * owner_share
        margin = revenue - owner_pay - energy - fixed_cost * trips

        hourly.append({
            "hour": hour,
            "total_demand": round(float(demand.sum()), 0),
            "total_trips": round(float(trips.sum()), 0),
            "total_revenue": round(float(revenue.sum()), 0),
            "total_margin": round(float(margin.sum()), 0),
            "avg_surge": round(float(surge.mean()), 2),
            "max_surge": round(float(surge.max()), 2),
            "fleet_utilization": round(float(trips.sum() / max(fleet.sum(), 1)), 3),
        })

        fleet = grid.reposition_fleet(fleet, demand, strength=0.15)

    return {
        "city": city_id,
        "platform": platform_id,
        "start_hour": start_hour,
        "n_hours": n_hours,
        "hourly": hourly,
    }
