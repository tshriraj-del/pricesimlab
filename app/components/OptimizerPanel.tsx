"use client";

import { useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";
import { api } from "../lib/api";
import type { Scenario, OptimizeResponse } from "../lib/types";
import { fmtUSD } from "../lib/format";

const GRID = "#232830";
const AXIS = { fill: "#7D8694", fontSize: 11 };
const tooltipStyle = { background: "#1C2028", border: "1px solid #232830", borderRadius: 10, color: "#E8EAED", boxShadow: "0 4px 16px rgba(0,0,0,0.4)" };

export default function OptimizerPanel({ scenario }: { scenario: Scenario }) {
  const [objective, setObjective] = useState("platform_margin");
  const [data, setData] = useState<OptimizeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function run() {
    setLoading(true);
    setErr(null);
    try {
      setData(await api.optimize(scenario, objective));
    } catch (e) {
      setErr(String(e));
    } finally {
      setLoading(false);
    }
  }

  const curve = data
    ? data.curve.surge.map((s, i) => ({
        surge: s,
        value: Math.round(data.curve.objective_value[i]),
      }))
    : [];

  const objLabel = objective === "platform_margin" ? "Platform Margin" : "Gross Revenue";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select
          className="field max-w-[200px]"
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
        >
          <option value="platform_margin">Maximize Platform Margin</option>
          <option value="gross_revenue">Maximize Gross Revenue</option>
        </select>
        <button className="btn-primary" onClick={run} disabled={loading}>
          {loading ? (
            <>
              <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              Optimizing…
            </>
          ) : (
            "Find optimal price"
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
            <Stat label="Optimal surge" value={`${data.optimal.surge_multiplier.toFixed(2)}×`} />
            <Stat label={`Optimal ${objLabel.toLowerCase()}`} value={fmtUSD((data.optimal as unknown as Record<string, number>)[objective])} highlight />
            <Stat label="Auto-rule surge" value={`${data.auto.surge_multiplier.toFixed(2)}×`} />
            <Stat
              label="Uplift vs auto-rule"
              value={`${data.uplift_vs_auto >= 0 ? "+" : ""}${fmtUSD(data.uplift_vs_auto)}`}
              positive={data.uplift_vs_auto >= 0}
            />
          </div>

          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={curve} margin={{ top: 10, right: 20, left: 0, bottom: 10 }}>
              <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
              <XAxis
                dataKey="surge"
                tick={AXIS}
                stroke={GRID}
                tickFormatter={(v) => `${v.toFixed(1)}×`}
                label={{ value: "Surge multiplier", fill: "#7D8694", fontSize: 11, dy: 14 }}
              />
              <YAxis tick={AXIS} stroke={GRID} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(v: number) => fmtUSD(v)}
                labelFormatter={(v: number) => `Surge ${v.toFixed(2)}×`}
              />
              <ReferenceLine
                x={data.optimal.surge_multiplier}
                stroke="#22C55E"
                strokeWidth={2}
                label={{ value: "optimum", fill: "#22C55E", fontSize: 10, position: "top" }}
              />
              <Line type="monotone" dataKey="value" name={objLabel} stroke="#E82127" strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
          <p className="text-xs text-tesla-muted">
            The solver scans the full surge range and refines the peak — finding the
            price the rule-based auto-surge leaves on the table.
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
  positive,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  positive?: boolean;
}) {
  return (
    <div className="stat-card">
      <div className="text-[10px] uppercase tracking-widest text-tesla-muted">{label}</div>
      <div
        className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
          highlight ? "text-tesla-red" : positive === false ? "text-amber-400" : positive ? "text-emerald-400" : "text-tesla-text"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
