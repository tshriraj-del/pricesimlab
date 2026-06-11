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
};
