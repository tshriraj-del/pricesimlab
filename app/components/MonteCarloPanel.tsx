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

const GRID = "#232830";
const AXIS = { fill: "#7D8694", fontSize: 11 };
const tooltipStyle = { background: "#1C2028", border: "1px solid #232830", borderRadius: 10, color: "#E8EAED", boxShadow: "0 4px 16px rgba(0,0,0,0.4)" };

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
          {loading ? (
            <>
              <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              Simulating…
            </>
          ) : (
            "Run Monte Carlo"
          )}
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
                label={{ value: "Platform margin outcome", fill: "#7D8694", fontSize: 11, dy: 14 }}
              />
              <YAxis tick={AXIS} stroke={GRID} />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(v: number) => [`${v} runs`, "frequency"]}
                labelFormatter={(v: number) => `≈ ${fmtUSD(v)}`}
              />
              <ReferenceLine x={0} stroke="#E82127" strokeDasharray="4 4" />
              <ReferenceLine x={data.platform_margin.p50} stroke="#22C55E" strokeWidth={2} label={{ value: "P50", fill: "#22C55E", fontSize: 10, position: "top" }} />
              <Bar dataKey="count" fill="#38BDF8" radius={[3, 3, 0, 0]} />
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
    <div className="stat-card">
      <div className="text-[10px] uppercase tracking-widest text-tesla-muted">{label}</div>
      <div
        className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
          danger ? "text-tesla-red" : highlight ? "text-emerald-400" : "text-tesla-text"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
