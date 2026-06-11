"use client";

import { useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { api } from "../lib/api";
import type { Scenario, MonteCarloResponse } from "../lib/types";
import { fmtUSD } from "../lib/format";

const GRID = "#2A3038";
const AXIS = { fill: "#8A929E", fontSize: 12 };

export default function MonteCarloPanel({ scenario }: { scenario: Scenario }) {
  const [runs, setRuns] = useState(10000);
  const [data, setData] = useState<MonteCarloResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function run() {
    setLoading(true);
    setErr(null);
    try {
      setData(await api.montecarlo(scenario, runs));
    } catch (e) {
      setErr(String(e));
    } finally {
      setLoading(false);
    }
  }

  const hist = data
    ? data.margin_histogram.counts.map((c, i) => {
        const lo = data.margin_histogram.bin_edges[i];
        const hi = data.margin_histogram.bin_edges[i + 1];
        return { mid: (lo + hi) / 2, count: c };
      })
    : [];

  const riskPct = data ? data.prob_negative_margin * 100 : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-xs text-tesla-muted">
          Runs
          <select
            className="field ml-2 inline-block w-28"
            value={runs}
            onChange={(e) => setRuns(parseInt(e.target.value))}
          >
            <option value={5000}>5,000</option>
            <option value={10000}>10,000</option>
            <option value={25000}>25,000</option>
            <option value={50000}>50,000</option>
          </select>
        </label>
        <button className="btn-primary" onClick={run} disabled={loading}>
          {loading ? "Simulating…" : "🎲 Run Monte Carlo"}
        </button>
        <span className="text-xs text-tesla-muted">
          Scenario: <span className="text-tesla-text">{scenario.name}</span>
        </span>
      </div>

      {err && <p className="text-sm text-tesla-red">{err}</p>}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Margin P10" value={fmtUSD(data.platform_margin.p10)} />
            <Stat label="Margin P50 (median)" value={fmtUSD(data.platform_margin.p50)} highlight />
            <Stat label="Margin P90" value={fmtUSD(data.platform_margin.p90)} />
            <Stat
              label="P(negative margin)"
              value={`${riskPct.toFixed(1)}%`}
              danger={riskPct > 10}
            />
          </div>

          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={hist} margin={{ top: 10, right: 20, left: 0, bottom: 10 }}>
              <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="mid"
                tick={AXIS}
                stroke={GRID}
                tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                label={{ value: "Platform margin outcome", fill: "#8A929E", fontSize: 12, dy: 14 }}
              />
              <YAxis tick={AXIS} stroke={GRID} />
              <Tooltip
                contentStyle={{ background: "#1C2128", border: "1px solid #2A3038", borderRadius: 8, color: "#E6E8EB" }}
                formatter={(v: number) => [`${v} runs`, "frequency"]}
                labelFormatter={(v: number) => `≈ ${fmtUSD(v)}`}
              />
              <ReferenceLine x={0} stroke="#E82127" strokeDasharray="4 4" />
              <ReferenceLine x={data.platform_margin.p50} stroke="#16A34A" strokeWidth={2} label={{ value: "P50", fill: "#16A34A", fontSize: 11, position: "top" }} />
              <Bar dataKey="count" fill="#0EA5E9" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <p className="text-xs text-tesla-muted">
            {data.runs.toLocaleString()} simulations with stochastic elasticity,
            demand, and energy cost. Ship the range, not the point estimate — the
            red line marks break-even, so any mass to its left is downside risk.
          </p>
        </>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  highlight,
  danger,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="rounded-lg border border-tesla-border bg-tesla-panel2 px-3 py-2.5">
      <div className="text-[11px] uppercase tracking-wide text-tesla-muted">{label}</div>
      <div
        className={`mt-0.5 text-lg font-semibold tabular-nums ${
          danger ? "text-tesla-red" : highlight ? "text-emerald-400" : "text-tesla-text"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
