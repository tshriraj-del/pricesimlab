// Shared types mirroring the Python API contracts.

export interface Scenario {
  name: string;
  base_price_per_mile: number;
  avg_trip_miles: number;
  surge_min: number;
  surge_max: number;
  elasticity: number;
  fleet_availability: number;
  time_slot: string;
  zone_type: string;
  demand_index: number;
  energy_cost_per_mile: number;
  owner_share: number;
  fixed_cost_per_trip: number;
}

export interface SimResult {
  name: string;
  surge_multiplier: number;
  effective_price_per_mile: number;
  effective_fare: number;
  total_requests: number;
  demand_after_price: number;
  trips_fulfilled: number;
  conversion_rate: number;
  fleet_utilization: number;
  gross_revenue: number;
  energy_cost: number;
  owner_earnings: number;
  platform_margin: number;
  owner_share_of_revenue: number;
  owner_health_ok: boolean;
}

export type Winners = Record<string, string>;

export interface SimulateResponse {
  results: SimResult[];
  winners: Winners;
}

export interface SensitivityResponse {
  curve: {
    surge: number[];
    effective_price_per_mile: number[];
    conversion_rate: number[];
    gross_revenue: number[];
    platform_margin: number[];
  };
  heatmap: {
    demand_axis: number[];
    fleet_axis: number[];
    margin_matrix: number[][];
  };
}

export interface OptimizeResponse {
  optimal: SimResult & { objective: string };
  auto: SimResult;
  uplift_vs_auto: number;
  curve: { surge: number[]; objective_value: number[] };
}

export interface Pctiles {
  p10: number;
  p50: number;
  p90: number;
  mean: number;
  std: number;
}

export interface MonteCarloResponse {
  name: string;
  runs: number;
  platform_margin: Pctiles;
  gross_revenue: Pctiles;
  prob_negative_margin: number;
  margin_histogram: { counts: number[]; bin_edges: number[] };
}

export interface CalibrationFit {
  elasticity: number;
  intercept: number;
  r_squared: number;
  n: number;
}

export interface CalibrationResponse {
  pooled: CalibrationFit | null;
  per_zone: Record<string, CalibrationFit>;
}

export interface BaselineResponse {
  rows: Record<string, string | number>[];
  aggregates: {
    avg_fare: number;
    avg_trips: number;
    avg_conversion: number;
    avg_revenue: number;
    avg_margin: number;
  };
}

export interface SummaryResponse {
  summary: string;
  source: "claude" | "fallback";
}

export interface MetaResponse {
  time_slots: string[];
  zones: string[];
  defaults: Scenario;
  healthy_owner_share: number;
}
