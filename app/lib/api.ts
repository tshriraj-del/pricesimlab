// Thin typed fetch wrapper around the Python API. Uses same-origin "/api"
// (Vercel serves the Python function at the same origin). Override with
// NEXT_PUBLIC_API_BASE for split deployments.

import type {
  Scenario,
  SimulateResponse,
  SensitivityResponse,
  OptimizeResponse,
  MonteCarloResponse,
  CalibrationResponse,
  BaselineResponse,
  SummaryResponse,
  MetaResponse,
  PlatformCityPreset,
  CrossPlatformResponse,
  GeoSnapshotResponse,
  GeoTimeSeriesResponse,
  EquilibriumResponse,
  RegulationImpactResponse,
  SubscriptionAnalysis,
  CompetitiveMeta,
} from "./types";

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} failed: ${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}

export const api = {
  meta: () => get<MetaResponse>("/api/meta"),
  baseline: () => get<BaselineResponse>("/api/baseline"),
  calibrate: () => get<CalibrationResponse>("/api/calibrate"),
  simulate: (scenarios: Scenario[]) =>
    post<SimulateResponse>("/api/simulate", { scenarios }),
  sensitivity: (scenario: Scenario) =>
    post<SensitivityResponse>("/api/sensitivity", { scenario }),
  optimize: (scenario: Scenario, objective = "platform_margin") =>
    post<OptimizeResponse>("/api/optimize", { scenario, objective }),
  montecarlo: (scenario: Scenario, runs = 10000) =>
    post<MonteCarloResponse>("/api/montecarlo", { scenario, runs }),
  summary: (scenarios: Scenario[]) =>
    post<SummaryResponse>("/api/summary", { scenarios }),
  platformCityPreset: (platformId: string, cityId: string) =>
    get<PlatformCityPreset>(`/api/platforms/${platformId}/cities/${cityId}`),
  crossPlatform: (cityId: string) =>
    get<CrossPlatformResponse>(`/api/compare/${cityId}`),
  geoSnapshot: (cityId: string, platformId: string, hour: number, demand = 5000, fleet = 3000) =>
    get<GeoSnapshotResponse>(`/api/geo/${cityId}/${platformId}?hour=${hour}&total_demand=${demand}&total_fleet=${fleet}`),
  geoTimeSeries: (cityId: string, platformId: string, startHour = 6, nHours = 18) =>
    get<GeoTimeSeriesResponse>(`/api/geo/${cityId}/${platformId}/timeseries?start_hour=${startHour}&n_hours=${nHours}`),
  equilibrium: (cityId: string, regulation = "free_market") =>
    get<EquilibriumResponse>(`/api/competitive/equilibrium/${cityId}?regulation=${regulation}`),
  regulationImpact: (cityId: string) =>
    get<RegulationImpactResponse>(`/api/competitive/regulation-impact/${cityId}`),
  subscriptionAnalysis: (cityId: string, platformId: string) =>
    get<SubscriptionAnalysis>(`/api/competitive/subscription/${cityId}/${platformId}`),
  competitiveMeta: () =>
    get<CompetitiveMeta>("/api/competitive/meta"),
};
