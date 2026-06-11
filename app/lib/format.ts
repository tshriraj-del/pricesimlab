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

// Three differentiated starter scenarios chosen so the out-of-box view is
// compelling: a healthy baseline, an airport premium, and an off-peak incentive.
export const DEFAULT_SCENARIOS: Scenario[] = [
  {
    name: "Fleet Baseline",
    base_price_per_mile: 1.2,
    avg_trip_miles: 5.0,
    surge_min: 1.0,
    surge_max: 2.2,
    elasticity: -0.8,
    fleet_availability: 70,
    time_slot: "Morning Peak",
    zone_type: "Downtown",
    demand_index: 1.0,
    energy_cost_per_mile: 0.05,
    owner_share: 0.7,
    fixed_cost_per_trip: 0.9,
  },
  {
    name: "Airport Premium",
    base_price_per_mile: 1.5,
    avg_trip_miles: 12.0,
    surge_min: 1.1,
    surge_max: 2.0,
    elasticity: -0.6,
    fleet_availability: 55,
    time_slot: "Evening Peak",
    zone_type: "Airport",
    demand_index: 1.3,
    energy_cost_per_mile: 0.05,
    owner_share: 0.7,
    fixed_cost_per_trip: 0.9,
  },
  {
    name: "Off-Peak Incentive",
    base_price_per_mile: 1.0,
    avg_trip_miles: 4.0,
    surge_min: 1.0,
    surge_max: 1.4,
    elasticity: -1.1,
    fleet_availability: 85,
    time_slot: "Afternoon Off-Peak",
    zone_type: "Campus",
    demand_index: 0.8,
    energy_cost_per_mile: 0.05,
    owner_share: 0.72,
    fixed_cost_per_trip: 0.9,
  },
];

// Metric metadata for the comparison table.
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
  { key: "owner_earnings", label: "Owner Payout", fmt: fmtUSD },
  { key: "platform_margin", label: "Tesla Margin", fmt: fmtUSD },
];
