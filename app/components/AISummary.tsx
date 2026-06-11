"use client";

import { useState } from "react";
import { api } from "../lib/api";
import type { Scenario, SummaryResponse } from "../lib/types";

export default function AISummary({ scenarios }: { scenarios: Scenario[] }) {
  const [data, setData] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function run() {
    setLoading(true);
    setErr(null);
    try {
      setData(await api.summary(scenarios));
    } catch (e) {
      setErr(String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-tesla-muted">
        Claude reads the full numeric output and returns a plain-English readout:
        best scenario, fleet-owner health flags, deploy/iterate/discard calls, and
        supply–demand imbalances. The API key stays server-side.
      </p>

      <button className="btn-primary" onClick={run} disabled={loading}>
        {loading ? (
          <>
            <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            Analyzing…
          </>
        ) : (
          "✨ Generate AI Summary"
        )}
      </button>

      {err && <p className="text-sm text-tesla-red">{err}</p>}

      {data && (
        <div className="rounded-xl border border-tesla-border bg-tesla-panel2 p-5">
          <div className="mb-2 flex items-center gap-2">
            <span className="chip">
              {data.source === "claude" ? "🤖 Claude" : "📐 Local fallback"}
            </span>
          </div>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-tesla-text">
            {data.summary}
          </p>
        </div>
      )}
    </div>
  );
}
