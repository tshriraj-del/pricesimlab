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

const GRID = "#2A3038";
const AXIS = { fill: "#8A929E", fontSize: 12 };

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

  const objLabel = objective === "platform_margin" ? "Tesla Margin" : "Gross Revenue";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select
          className="field max-w-[200px]"
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
        >
          <option value="platform_margin">Maximize Tesla Margin</option>
          <option value="gross_revenue">Maximize Gross Revenue</option>
        </select>
        <button className="btn-primary" onClick={run} disabled={loading}>
          {loading ? "Optimizing…" : "⚙ Find optimal price"}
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
                label={{ value: "Surge multiplier", fill: "#8A929E", fontSize: 12, dy: 14 }}
              />
              <YAxis tick={AXIS} stroke={GRID} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
              <Tooltip
                contentStyle={{ background: "#1C2128", border: "1px solid #2A3038", borderRadius: 8, color: "#E6E8EB" }}
                formatter={(v: number) => fmtUSD(v)}
                labelFormatter={(v: number) => `Surge ${v.toFixed(2)}×`}
              />
              <ReferenceLine
                x={data.optimal.surge_multiplier}
                stroke="#16A34A"
                strokeWidth={2}
                label={{ value: "optimum", fill: "#16A34A", fontSize: 11, position: "top" }}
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
    <div className="rounded-lg border border-tesla-border bg-tesla-panel2 px-3 py-2.5">
      <div className="text-[11px] uppercase tracking-wide text-tesla-muted">{label}</div>
      <div
        className={`mt-0.5 text-lg font-semibold tabular-nums ${
          highlight ? "text-tesla-red" : positive === false ? "text-amber-400" : positive ? "text-emerald-400" : "text-tesla-text"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
