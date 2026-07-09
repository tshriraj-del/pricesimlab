// Display formatting helpers + demo default scenarios.

import type { Scenario } from "./types";

export const fmtUSD = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export const fmtUSD2 = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtPct = (n: number) =>
  `${(n * 100).toFixed(1)}%`;

export const fmtInt = (n: number) =>
  Math.round(n).toLocaleString("en-US");

export const SUPPLY_MODEL_LABELS: Record<string, string> = {
  fleet_owner: "Fleet owners",
  gig_driver: "Gig drivers",
  company_fleet: "Company fleet",
};

export const DEFAULT_SCENARIOS: Scenario[] = [
  {
    name: "Tesla — Austin",
    base_price_per_mile: 0.64,
    avg_trip_miles: 6.5,
    surge_min: 1.0,
    surge_max: 2.5,
    elasticity: -0.8,
    fleet_availability: 70,
    time_slot: "Morning Peak",
    zone_type: "Downtown",
    demand_index: 1.0,
    energy_cost_per_mile: 0.04,
    owner_share: 0.7,
    fixed_cost_per_trip: 0.80,
    platform: "tesla",
    city: "austin",
  },
  {
    name: "Uber — San Francisco",
    base_price_per_mile: 2.16,
    avg_trip_miles: 4.5,
    surge_min: 1.0,
    surge_max: 3.0,
    elasticity: -0.7,
    fleet_availability: 65,
    time_slot: "Evening Peak",
    zone_type: "Downtown",
    demand_index: 1.3,
    energy_cost_per_mile: 0.06,
    owner_share: 0.75,
    fixed_cost_per_trip: 1.80,
    platform: "uber",
    city: "sf",
  },
  {
    name: "Waymo — Los Angeles",
    base_price_per_mile: 1.83,
    avg_trip_miles: 8.0,
    surge_min: 1.0,
    surge_max: 2.0,
    elasticity: -0.5,
    fleet_availability: 55,
    time_slot: "Afternoon Off-Peak",
    zone_type: "Airport",
    demand_index: 1.2,
    energy_cost_per_mile: 0.06,
    owner_share: 0.0,
    fixed_cost_per_trip: 1.60,
    platform: "waymo",
    city: "la",
  },
];

export const METRICS: {
  key: string;
  label: string;
  fmt: (n: number) => string;
}[] = [
  { key: "surge_multiplier", label: "Surge", fmt: (n) => `${n.toFixed(2)}×` },
  { key: "effective_fare", label: "Eff. Fare", fmt: fmtUSD2 },
  { key: "trips_fulfilled", label: "Trips", fmt: fmtInt },
  { key: "conversion_rate", label: "Conversion", fmt: fmtPct },
  { key: "fleet_utilization", label: "Fleet Util.", fmt: fmtPct },
  { key: "gross_revenue", label: "Gross Revenue", fmt: fmtUSD },
  { key: "owner_earnings", label: "Supply Payout", fmt: fmtUSD },
  { key: "platform_margin", label: "Platform Margin", fmt: fmtUSD },
];
