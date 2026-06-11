"use client";

import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import type { SimResult, SensitivityResponse, BaselineResponse } from "../lib/types";
import { fmtUSD, fmtPct } from "../lib/format";

const AXIS = { fill: "#8A929E", fontSize: 12 };
const GRID = "#2A3038";
const tooltipStyle = {
  background: "#1C2128",
  border: "1px solid #2A3038",
  borderRadius: 8,
  color: "#E6E8EB",
};

// Diverging Red→Yellow→Green color for the heatmap, normalized to [0,1].
function heatColor(t: number): string {
  const clamp = Math.max(0, Math.min(1, t));
  // 0 -> red(232,33,39), 0.5 -> amber(217,119,6), 1 -> green(22,163,74)
  const stops =
    clamp < 0.5
      ? mix([232, 33, 39], [217, 119, 6], clamp / 0.5)
      : mix([217, 119, 6], [22, 163, 74], (clamp - 0.5) / 0.5);
  return `rgb(${stops[0]}, ${stops[1]}, ${stops[2]})`;
}
function mix(a: number[], b: number[], t: number): number[] {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t));
}

export function RevenueBarChart({
  results,
  baseline,
  showBaseline,
}: {
  results: SimResult[];
  baseline: BaselineResponse | null;
  showBaseline: boolean;
}) {
  const data = results.map((r) => ({
    name: r.name,
    "Gross Revenue": Math.round(r.gross_revenue),
    "Owner Payout": Math.round(r.owner_earnings),
    "Tesla Margin": Math.round(r.platform_margin),
  }));
  return (
    <ResponsiveContainer width="100%" height={340}>
      <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="name" tick={AXIS} stroke={GRID} />
        <YAxis tick={AXIS} stroke={GRID} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => fmtUSD(v)} />
        <Legend wrapperStyle={{ fontSize: 12, color: "#8A929E" }} />
        {showBaseline && baseline && (
          <ReferenceLine
            y={Math.round(baseline.aggregates.avg_revenue)}
            stroke="#8A929E"
            strokeDasharray="6 4"
            label={{ value: "Baseline rev.", fill: "#8A929E", fontSize: 11, position: "insideTopRight" }}
          />
        )}
        <Bar dataKey="Gross Revenue" fill="#E82127" radius={[3, 3, 0, 0]} />
        <Bar dataKey="Owner Payout" fill="#0EA5E9" radius={[3, 3, 0, 0]} />
        <Bar dataKey="Tesla Margin" fill="#16A34A" radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function SensitivityChart({
  sensitivity,
  baseline,
  showBaseline,
}: {
  sensitivity: SensitivityResponse;
  baseline: BaselineResponse | null;
  showBaseline: boolean;
}) {
  const data = sensitivity.curve.surge.map((s, i) => ({
    surge: s,
    conversion: sensitivity.curve.conversion_rate[i],
    margin: Math.round(sensitivity.curve.platform_margin[i]),
  }));
  return (
    <ResponsiveContainer width="100%" height={340}>
      <LineChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
        <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
        <XAxis
          dataKey="surge"
          tick={AXIS}
          stroke={GRID}
          tickFormatter={(v) => `${v.toFixed(1)}×`}
          label={{ value: "Surge multiplier", fill: "#8A929E", fontSize: 12, dy: 16 }}
        />
        <YAxis
          tick={AXIS}
          stroke={GRID}
          tickFormatter={(v) => fmtPct(v)}
          domain={[0, "auto"]}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          formatter={(v: number, n: string) =>
            n === "conversion" ? fmtPct(v) : fmtUSD(v)
          }
          labelFormatter={(v: number) => `Surge ${v.toFixed(2)}×`}
        />
        {showBaseline && baseline && (
          <ReferenceLine
            y={baseline.aggregates.avg_conversion}
            stroke="#8A929E"
            strokeDasharray="6 4"
            label={{ value: "Baseline conv.", fill: "#8A929E", fontSize: 11, position: "insideBottomRight" }}
          />
        )}
        <Line
          type="monotone"
          dataKey="conversion"
          name="conversion"
          stroke="#E82127"
          strokeWidth={2.5}
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function MarginHeatmap({ sensitivity }: { sensitivity: SensitivityResponse }) {
  const { demand_axis, fleet_axis, margin_matrix } = sensitivity.heatmap;
  const flat = margin_matrix.flat();
  const min = Math.min(...flat);
  const max = Math.max(...flat);
  const range = max - min || 1;

  return (
    <div className="space-y-2">
      <div className="flex">
        <div className="flex flex-col justify-between pr-2 text-[10px] text-tesla-muted">
          {/* y-axis labels (demand) shown top→bottom reversed so high demand on top */}
        </div>
        <div className="flex-1">
          <div
            className="grid gap-px"
            style={{
              gridTemplateColumns: `repeat(${fleet_axis.length}, minmax(0, 1fr))`,
            }}
          >
            {/* render rows top = highest demand */}
            {[...margin_matrix].reverse().map((row, ri) =>
              row.map((val, ci) => {
                const t = (val - min) / range;
                return (
                  <div
                    key={`${ri}-${ci}`}
                    title={`demand ${[...demand_axis].reverse()[ri].toFixed(2)}, fleet ${fleet_axis[ci].toFixed(0)}% → ${fmtUSD(val)}`}
                    className="aspect-square rounded-[2px]"
                    style={{ background: heatColor(t) }}
                  />
                );
              })
            )}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-tesla-muted">
            <span>fleet {fleet_axis[0].toFixed(0)}%</span>
            <span>supply availability →</span>
            <span>{fleet_axis[fleet_axis.length - 1].toFixed(0)}%</span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 text-[11px] text-tesla-muted">
        <span>↑ demand index ({demand_axis[demand_axis.length - 1].toFixed(1)} top, {demand_axis[0].toFixed(1)} bottom)</span>
        <span className="ml-auto flex items-center gap-1">
          low margin
          <span className="inline-block h-3 w-16 rounded" style={{ background: "linear-gradient(90deg,#E82127,#D97706,#16A34A)" }} />
          high
        </span>
      </div>
    </div>
  );
}
