"use client";

import type { SimResult, Winners, BaselineResponse } from "../lib/types";
import { METRICS, fmtUSD, fmtUSD2, fmtPct, fmtInt } from "../lib/format";

interface Props {
  results: SimResult[];
  winners: Winners;
  baseline: BaselineResponse | null;
  showBaseline: boolean;
}

function downloadCSV(results: SimResult[]) {
  const headers = ["Scenario", ...METRICS.map((m) => m.label)];
  const lines = [headers.join(",")];
  for (const r of results) {
    const row = [
      r.name,
      ...METRICS.map((m) => (r as unknown as Record<string, number>)[m.key]),
    ];
    lines.push(row.join(","));
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "pricesimlab_scenarios.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export default function ComparisonTable({
  results,
  winners,
  baseline,
  showBaseline,
}: Props) {
  const unhealthy = results.filter((r) => !r.owner_health_ok).map((r) => r.name);

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-xl border border-tesla-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gradient-to-r from-tesla-panel2 to-tesla-panel3 text-left text-tesla-muted">
              <th className="px-4 py-3 font-medium">Metric</th>
              {results.map((r) => (
                <th key={r.name} className="px-4 py-3 font-semibold text-tesla-text">
                  {r.name}
                </th>
              ))}
              {showBaseline && baseline && (
                <th className="px-4 py-3 font-medium italic text-tesla-muted">
                  Historical Baseline
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {METRICS.map((m, i) => {
              const winnerName = winners[m.key];
              const baseVal =
                m.key === "effective_fare"
                  ? baseline?.aggregates.avg_fare
                  : m.key === "trips_fulfilled"
                  ? baseline?.aggregates.avg_trips
                  : m.key === "conversion_rate"
                  ? baseline?.aggregates.avg_conversion
                  : m.key === "gross_revenue"
                  ? baseline?.aggregates.avg_revenue
                  : m.key === "platform_margin"
                  ? baseline?.aggregates.avg_margin
                  : undefined;
              return (
                <tr
                  key={m.key}
                  className="table-row-zebra transition-colors duration-100 hover:bg-tesla-panel3/60"
                >
                  <td className="px-4 py-2.5 font-medium text-tesla-muted">
                    {m.label}
                  </td>
                  {results.map((r) => {
                    const val = (r as unknown as Record<string, number>)[m.key];
                    const isWinner = winnerName === r.name && results.length > 1;
                    return (
                      <td
                        key={r.name}
                        className={`px-4 py-2.5 font-mono tabular-nums ${
                          isWinner
                            ? "bg-tesla-green/15 font-semibold text-emerald-300"
                            : "text-tesla-text"
                        }`}
                      >
                        {m.fmt(val)}
                      </td>
                    );
                  })}
                  {showBaseline && baseline && (
                    <td className="px-4 py-2.5 font-mono italic tabular-nums text-tesla-muted">
                      {baseVal === undefined
                        ? "—"
                        : m.key === "conversion_rate"
                        ? fmtPct(baseVal)
                        : m.key === "trips_fulfilled"
                        ? fmtInt(baseVal)
                        : m.key === "effective_fare"
                        ? fmtUSD2(baseVal)
                        : fmtUSD(baseVal)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {unhealthy.length > 0 && (
        <div className="rounded-xl border border-tesla-amber/30 bg-tesla-amber/5 px-4 py-3 text-sm text-amber-300">
          Fleet-owner payouts below the healthy 65% threshold in:{" "}
          <span className="font-semibold">{unhealthy.join(", ")}</span>. These
          scenarios risk owners pulling vehicles from the network (supply churn).
        </div>
      )}

      <button className="btn-ghost" onClick={() => downloadCSV(results)}>
        Download Results (CSV)
      </button>
    </div>
  );
}
