"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./lib/api";
import { DEFAULT_SCENARIOS } from "./lib/format";
import type {
  Scenario,
  SimulateResponse,
  SensitivityResponse,
  MetaResponse,
  BaselineResponse,
} from "./lib/types";
import ScenarioForm from "./components/ScenarioForm";
import ComparisonTable from "./components/ComparisonTable";
import { RevenueBarChart, SensitivityChart, MarginHeatmap } from "./components/Charts";
import OptimizerPanel from "./components/OptimizerPanel";
import MonteCarloPanel from "./components/MonteCarloPanel";
import CalibrationPanel from "./components/CalibrationPanel";
import AISummary from "./components/AISummary";
import SurgeMapPanel from "./components/SurgeMapPanel";
import MarketDynamicsPanel from "./components/MarketDynamicsPanel";

const TABS = ["Comparison", "Charts", "Optimizer", "Monte Carlo", "Surge Map", "Market Dynamics", "Calibration", "AI Summary"] as const;
type Tab = (typeof TABS)[number];

export default function Page() {
  const [scenarios, setScenarios] = useState<Scenario[]>(DEFAULT_SCENARIOS);
  const [numActive, setNumActive] = useState(3);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [tab, setTab] = useState<Tab>("Comparison");
  const [showBaseline, setShowBaseline] = useState(true);

  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [baseline, setBaseline] = useState<BaselineResponse | null>(null);
  const [sim, setSim] = useState<SimulateResponse | null>(null);
  const [sensitivity, setSensitivity] = useState<SensitivityResponse | null>(null);
  const [apiDown, setApiDown] = useState(false);

  const active = useMemo(() => scenarios.slice(0, numActive), [scenarios, numActive]);
  const selected = active[Math.min(selectedIdx, active.length - 1)] ?? active[0];

  useEffect(() => {
    api.meta().then(setMeta).catch(() => setApiDown(true));
    api.baseline().then(setBaseline).catch(() => {});
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .simulate(active)
        .then((r) => {
          setSim(r);
          setApiDown(false);
        })
        .catch(() => setApiDown(true));
    }, 250);
    return () => clearTimeout(t);
  }, [active]);

  useEffect(() => {
    if (!selected) return;
    const t = setTimeout(() => {
      api.sensitivity(selected).then(setSensitivity).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [selected]);

  const updateScenario = useCallback((idx: number, next: Scenario) => {
    setScenarios((prev) => prev.map((s, i) => (i === idx ? next : s)));
  }, []);

  const applyCalibration = useCallback((zone: string, elasticity: number) => {
    setScenarios((prev) =>
      prev.map((s) => (s.zone_type === zone ? { ...s, elasticity: Math.round(elasticity * 10) / 10 } : s))
    );
  }, []);

  return (
    <main className="relative mx-auto max-w-7xl px-4 py-6 lg:px-8">
      {/* Top glow accent */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-glow-top" />

      {/* Header */}
      <header className="relative mb-8 flex flex-col gap-3 border-b border-tesla-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="bg-gradient-to-r from-tesla-red via-red-400 to-tesla-red bg-clip-text text-3xl font-black tracking-tight text-transparent">
              PriceSimLab
            </h1>
            <span className="chip">Multi-Platform Edition</span>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-tesla-muted">
            Dynamic-pricing simulation for autonomous &amp; ride-hailing networks.
            Compare Tesla, Uber, Waymo, and Lyft economics across cities —
            model revenue, margin, and rider conversion <em className="text-tesla-text/80">before</em> a price
            change ships.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-tesla-muted transition-colors hover:text-tesla-text">
          <input
            type="checkbox"
            checked={showBaseline}
            onChange={(e) => setShowBaseline(e.target.checked)}
            className="h-4 w-4 accent-tesla-red"
          />
          Overlay historical baseline
        </label>
      </header>

      {apiDown && (
        <div className="mb-4 rounded-xl border border-tesla-red/30 bg-tesla-red/5 px-4 py-3 text-sm text-red-300 shadow-glow-sm">
          Can&apos;t reach the Python API. Run the full stack with{" "}
          <code className="rounded bg-black/40 px-1.5 py-0.5 text-xs">vercel dev</code> (Next alone
          won&apos;t serve <code className="rounded bg-black/40 px-1.5 py-0.5 text-xs">/api/*</code>).
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr]">
        {/* Sidebar */}
        <aside className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-tesla-muted">
              Scenarios
            </h2>
            <div className="flex gap-1">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  onClick={() => setNumActive(n)}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold transition-all duration-150 ${
                    numActive === n
                      ? "bg-tesla-red text-white shadow-glow-sm"
                      : "border border-tesla-border bg-tesla-panel2 text-tesla-muted hover:border-tesla-border-light hover:text-tesla-text"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          {meta &&
            active.map((scn, i) => (
              <ScenarioForm
                key={i}
                index={i}
                scenario={scn}
                zones={meta.zones}
                slots={meta.time_slots}
                platforms={meta.platforms}
                cities={meta.cities}
                onChange={(next) => updateScenario(i, next)}
              />
            ))}
          {!meta && !apiDown && (
            <div className="panel text-sm text-tesla-muted">Loading engine metadata…</div>
          )}
        </aside>

        {/* Main: tabs */}
        <section className="space-y-4">
          {/* Tab bar — pill style */}
          <div className="flex flex-wrap gap-1 rounded-xl bg-tesla-panel2/60 p-1 backdrop-blur-sm">
            {TABS.map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-all duration-150 ${
                  tab === t
                    ? "bg-tesla-red/15 text-tesla-text shadow-sm ring-1 ring-tesla-red/20"
                    : "text-tesla-muted hover:bg-tesla-panel3 hover:text-tesla-text"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Selected-scenario picker */}
          {["Charts", "Optimizer", "Monte Carlo"].includes(tab) && (
            <div className="flex items-center gap-2 text-xs text-tesla-muted">
              Analyzing:
              <select
                className="field max-w-[220px]"
                value={selectedIdx}
                onChange={(e) => setSelectedIdx(parseInt(e.target.value))}
              >
                {active.map((s, i) => (
                  <option key={i} value={i}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="panel min-h-[420px]">
            {tab === "Comparison" &&
              (sim ? (
                <ComparisonTable
                  results={sim.results}
                  winners={sim.winners}
                  baseline={baseline}
                  showBaseline={showBaseline}
                />
              ) : (
                <Empty />
              ))}

            {tab === "Charts" && (
              <div className="space-y-8">
                <div>
                  <h3 className="mb-3 text-sm font-semibold text-tesla-text">
                    Revenue vs Supply Payout vs Platform Margin
                  </h3>
                  {sim ? (
                    <RevenueBarChart
                      results={sim.results}
                      baseline={baseline}
                      showBaseline={showBaseline}
                    />
                  ) : (
                    <Empty />
                  )}
                </div>
                <div>
                  <h3 className="mb-3 text-sm font-semibold text-tesla-text">
                    Conversion sensitivity across surge range — {selected?.name}
                  </h3>
                  {sensitivity ? (
                    <SensitivityChart
                      sensitivity={sensitivity}
                      baseline={baseline}
                      showBaseline={showBaseline}
                    />
                  ) : (
                    <Empty />
                  )}
                </div>
                <div>
                  <h3 className="mb-3 text-sm font-semibold text-tesla-text">
                    Platform margin: demand index × fleet availability — {selected?.name}
                  </h3>
                  {sensitivity ? <MarginHeatmap sensitivity={sensitivity} /> : <Empty />}
                </div>
              </div>
            )}

            {tab === "Optimizer" && selected && <OptimizerPanel scenario={selected} />}
            {tab === "Monte Carlo" && selected && <MonteCarloPanel scenario={selected} />}

            {tab === "Surge Map" && <SurgeMapPanel />}

            {tab === "Market Dynamics" && <MarketDynamicsPanel />}

            {tab === "Calibration" && (
              <CalibrationPanel scenarios={active} onApply={applyCalibration} />
            )}
            {tab === "AI Summary" && <AISummary scenarios={active} />}
          </div>
        </section>
      </div>

      <footer className="mt-10 border-t border-tesla-border pt-4 text-center text-[11px] tracking-wide text-tesla-muted">
        PriceSimLab · numpy + FastAPI engine · Next.js + Recharts UI ·
        Tesla · Uber · Waymo · Lyft
      </footer>
    </main>
  );
}

function Empty() {
  return (
    <div className="flex h-48 items-center justify-center">
      <div className="flex items-center gap-2 text-sm text-tesla-muted">
        <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-tesla-muted border-t-transparent" />
        Running simulation…
      </div>
    </div>
  );
}
