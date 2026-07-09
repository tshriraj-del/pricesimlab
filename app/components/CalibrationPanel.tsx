"use client";

import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { CalibrationResponse, Scenario } from "../lib/types";

export default function CalibrationPanel({
  scenarios,
  onApply,
}: {
  scenarios: Scenario[];
  onApply: (zone: string, elasticity: number) => void;
}) {
  const [data, setData] = useState<CalibrationResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.calibrate().then(setData).catch((e) => setErr(String(e)));
  }, []);

  if (err) return <p className="text-sm text-tesla-red">{err}</p>;
  if (!data) return <p className="text-sm text-tesla-muted">Loading calibration…</p>;

  const zonesInUse = new Set(scenarios.map((s) => s.zone_type));

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-tesla-muted">
        Elasticity fitted from 28 days of historical data by regressing{" "}
        <span className="font-mono text-tesla-text">ln(trips)</span> on{" "}
        <span className="font-mono text-tesla-text">ln(fare)</span> — the slope is the
        elasticity. Use these as data-grounded inputs instead of guessing.
      </p>

      {data.pooled && (
        <div className="stat-card">
          <div className="text-[10px] uppercase tracking-widest text-tesla-muted">
            Pooled (all zones)
          </div>
          <div className="mt-1.5 flex items-baseline gap-4">
            <span className="font-mono text-2xl font-semibold text-tesla-red tabular-nums">
              {data.pooled.elasticity.toFixed(3)}
            </span>
            <span className="font-mono text-xs text-tesla-muted">
              R² = {data.pooled.r_squared.toFixed(2)} · n = {data.pooled.n}
            </span>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-tesla-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gradient-to-r from-tesla-panel2 to-tesla-panel3 text-left text-tesla-muted">
              <th className="px-4 py-2.5 font-medium">Zone</th>
              <th className="px-4 py-2.5 font-medium">Fitted elasticity</th>
              <th className="px-4 py-2.5 font-medium">R²</th>
              <th className="px-4 py-2.5 font-medium">n</th>
              <th className="px-4 py-2.5 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(data.per_zone).map(([zone, fit]) => (
              <tr key={zone} className="table-row-zebra transition-colors duration-100 hover:bg-tesla-panel3/60">
                <td className="px-4 py-2.5 text-tesla-text">
                  {zone}
                  {zonesInUse.has(zone) && (
                    <span className="ml-2 chip">in use</span>
                  )}
                </td>
                <td className="px-4 py-2.5 font-mono tabular-nums text-tesla-text">
                  {fit.elasticity.toFixed(3)}
                </td>
                <td className="px-4 py-2.5 font-mono tabular-nums text-tesla-muted">
                  {fit.r_squared.toFixed(2)}
                </td>
                <td className="px-4 py-2.5 font-mono tabular-nums text-tesla-muted">{fit.n}</td>
                <td className="px-4 py-2.5">
                  <button
                    className="text-xs font-semibold text-tesla-red transition-colors hover:text-red-400"
                    onClick={() => onApply(zone, fit.elasticity)}
                  >
                    Apply to matching scenarios
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
