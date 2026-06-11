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

const TABS = ["Comparison", "Charts", "Optimizer", "Monte Carlo", "Calibration", "AI Summary"] as const;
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

  // Load static metadata + baseline once.
  useEffect(() => {
    api.meta().then(setMeta).catch(() => setApiDown(true));
    api.baseline().then(setBaseline).catch(() => {});
  }, []);

  // Re-simulate whenever the active scenarios change (debounced).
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

  // Re-fetch sensitivity for the selected scenario (debounced).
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
    <main className="mx-auto max-w-7xl px-4 py-6 lg:px-8">
      {/* Header */}
      <header className="mb-6 flex flex-col gap-2 border-b border-tesla-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <span className="text-tesla-red text-2xl font-black tracking-tight">PriceSimLab</span>
            <span className="chip">Tesla Robotaxi Edition</span>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-tesla-muted">
            Dynamic-pricing simulation &amp; scenario planning for an autonomous ride
            network. Model revenue, Tesla margin, rider conversion, and fleet
            utilization <em>before</em> a price change ships.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-tesla-muted">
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
        <div className="mb-4 rounded-lg border border-tesla-red/40 bg-tesla-red/10 px-4 py-3 text-sm text-red-300">
          ⚠️ Can&apos;t reach the Python API. Run the full stack with{" "}
          <code className="rounded bg-black/40 px-1">vercel dev</code> (Next alone
          won&apos;t serve <code>/api/*</code>).
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr]">
        {/* Sidebar: scenario configuration */}
        <aside className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-tesla-muted">
              Scenarios
            </h2>
            <div className="flex gap-1">
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  onClick={() => setNumActive(n)}
                  className={`h-7 w-7 rounded-md text-xs font-semibold ${
                    numActive === n
                      ? "bg-tesla-red text-white"
                      : "border border-tesla-border bg-tesla-panel2 text-tesla-muted"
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
                onChange={(next) => updateScenario(i, next)}
              />
            ))}
          {!meta && !apiDown && (
            <div className="panel text-sm text-tesla-muted">Loading engine metadata…</div>
          )}
        </aside>

        {/* Main: tabs */}
        <section className="space-y-4">
          {/* Tab bar */}
          <div className="flex flex-wrap gap-1 border-b border-tesla-border">
            {TABS.map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                  tab === t
                    ? "border-tesla-red text-tesla-text"
                    : "border-transparent text-tesla-muted hover:text-tesla-text"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Selected-scenario picker (for single-scenario analyses) */}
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
                    Revenue vs Owner Payout vs Tesla Margin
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
                    Tesla margin: demand index × fleet availability — {selected?.name}
                  </h3>
                  {sensitivity ? <MarginHeatmap sensitivity={sensitivity} /> : <Empty />}
                </div>
              </div>
            )}

            {tab === "Optimizer" && selected && <OptimizerPanel scenario={selected} />}
            {tab === "Monte Carlo" && selected && <MonteCarloPanel scenario={selected} />}
            {tab === "Calibration" && (
              <CalibrationPanel scenarios={active} onApply={applyCalibration} />
            )}
            {tab === "AI Summary" && <AISummary scenarios={active} />}
          </div>
        </section>
      </div>

      <footer className="mt-10 border-t border-tesla-border pt-4 text-center text-xs text-tesla-muted">
        PriceSimLab · numpy + FastAPI engine · Next.js + Recharts UI · Claude for
        narratives · built for Vercel
      </footer>
    </main>
  );
}

function Empty() {
  return (
    <div className="flex h-48 items-center justify-center text-sm text-tesla-muted">
      Running simulation…
    </div>
  );
}
