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
  platform: string;
  city: string;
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

export interface PlatformProfile {
  id: string;
  name: string;
  base_price_per_mile: number;
  avg_trip_miles: number;
  energy_cost_per_mile: number;
  owner_share: number;
  fixed_cost_per_trip: number;
  surge_min: number;
  surge_max: number;
  elasticity: number;
  supply_model: "fleet_owner" | "gig_driver" | "company_fleet";
  has_driver: boolean;
}

export interface CityProfile {
  id: string;
  name: string;
  state: string;
  base_price_multiplier: number;
  demand_multiplier: number;
  avg_trip_miles: number;
  energy_cost_per_mile: number;
  fixed_cost_per_trip: number;
  surge_cap: number;
  regulation_notes: string;
}

export interface MetaResponse {
  time_slots: string[];
  zones: string[];
  defaults: Scenario;
  healthy_owner_share: number;
  platforms: Record<string, PlatformProfile>;
  cities: Record<string, CityProfile>;
}

export interface PlatformCityPreset {
  platform: PlatformProfile;
  city: CityProfile;
  scenario_defaults: Partial<Scenario>;
}

export interface CrossPlatformResponse {
  city: CityProfile;
  platforms: Array<PlatformCityPreset & { simulation: SimResult }>;
}

export interface GeoHexProperties {
  hex_id: string;
  demand: number;
  fleet: number;
  surge: number;
  trips: number;
  revenue: number;
  margin: number;
  eff_fare: number;
}

export interface GeoFeature {
  type: "Feature";
  properties: GeoHexProperties;
  geometry: { type: "Polygon"; coordinates: number[][][] };
}

export interface GeoSnapshotResponse {
  type: "FeatureCollection";
  features: GeoFeature[];
  summary: {
    city: string;
    platform: string;
    hour: number;
    total_demand: number;
    total_fleet: number;
    total_trips: number;
    total_revenue: number;
    total_margin: number;
    avg_surge: number;
    max_surge: number;
    n_hexes: number;
  };
}

export interface TimeSeriesHour {
  hour: number;
  total_demand: number;
  total_trips: number;
  total_revenue: number;
  total_margin: number;
  avg_surge: number;
  max_surge: number;
  fleet_utilization: number;
}

export interface GeoTimeSeriesResponse {
  city: string;
  platform: string;
  start_hour: number;
  n_hours: number;
  hourly: TimeSeriesHour[];
}

// ---------------------------------------------------------------------------
// Competitive dynamics types
// ---------------------------------------------------------------------------

export interface SubscriptionTier {
  id: string;
  name: string;
  platform_id: string;
  monthly_price: number;
  fare_discount: number;
  priority_matching: boolean;
  adoption_rate: number;
  avg_trips_per_month: number;
}

export interface RegulatoryScenario {
  id: string;
  name: string;
  description: string;
  surge_cap: number;
  price_floor_per_mile: number;
  min_driver_hourly: number;
  congestion_surcharge: number;
  av_permitted: boolean;
  data_sharing_required: boolean;
}

export interface PlatformEquilibrium {
  platform_id: string;
  platform_name: string;
  market_share: number;
  utility: number;
  price_per_mile: number;
  trips: number;
  revenue: number;
  margin: number;
  subscription_revenue: number;
  total_margin: number;
  congestion_cost: number;
  driver_cost_adj: number;
  surge_at_eq?: number;
}

export interface ConvergenceStep {
  iteration: number;
  prices: Record<string, number>;
  shares: Record<string, number>;
  margins: Record<string, number>;
}

export interface EquilibriumResponse {
  city: CityProfile;
  regulation: RegulatoryScenario | null;
  converged: boolean;
  iterations: number;
  equilibrium: Record<string, PlatformEquilibrium>;
  initial: Record<string, PlatformEquilibrium>;
  history: ConvergenceStep[];
}

export interface RegulationImpactResponse {
  city: CityProfile;
  scenarios: Record<string, {
    regulation: RegulatoryScenario;
    platforms: Record<string, PlatformEquilibrium>;
    converged: boolean;
    iterations: number;
  }>;
}

export interface LtvRow {
  monthly_churn: number;
  avg_lifetime_months: number;
  total_sub_revenue: number;
  total_discount_cost: number;
  net_ltv: number;
}

export interface TripRoiRow {
  trips_per_month: number;
  rider_savings: number;
  rider_roi: number;
  platform_net: number;
}

export interface SubscriptionAnalysis {
  platform: PlatformProfile;
  city: CityProfile;
  subscription: SubscriptionTier;
  avg_fare: number;
  discount_per_trip: number;
  breakeven_trips: number;
  ltv_analysis: LtvRow[];
  trip_roi: TripRoiRow[];
}

export interface CompetitiveMeta {
  regulations: Record<string, RegulatoryScenario>;
  subscriptions: Record<string, SubscriptionTier>;
}
