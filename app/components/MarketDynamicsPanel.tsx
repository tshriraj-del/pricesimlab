"use client";

import { useEffect, useState, useCallback } from "react";
import { api } from "../lib/api";
import { fmtUSD, fmtPct } from "../lib/format";
import type {
  EquilibriumResponse,
  RegulationImpactResponse,
  SubscriptionAnalysis,
  CompetitiveMeta,
  PlatformEquilibrium,
} from "../lib/types";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

const GRID = "#232830";
const AXIS = { fill: "#7D8694", fontSize: 11 };
const tooltipStyle = { background: "#1C2028", border: "1px solid #232830", borderRadius: 10, color: "#E8EAED", boxShadow: "0 4px 16px rgba(0,0,0,0.4)" };

const CITIES = [
  { id: "austin", label: "Austin" },
  { id: "sf", label: "San Francisco" },
  { id: "dallas", label: "Dallas" },
  { id: "la", label: "Los Angeles" },
  { id: "nyc", label: "New York City" },
  { id: "miami", label: "Miami" },
];

const PLATFORM_COLORS: Record<string, string> = {
  tesla: "#E82127",
  uber: "#38BDF8",
  waymo: "#34D399",
  lyft: "#F472B6",
};

const PLATFORM_TEXT: Record<string, string> = {
  tesla: "text-tesla-red",
  uber: "text-sky-400",
  waymo: "text-emerald-400",
  lyft: "text-pink-400",
};

type SubTab = "equilibrium" | "regulation" | "subscriptions";

export default function MarketDynamicsPanel() {
  const [city, setCity] = useState("austin");
  const [regulation, setRegulation] = useState("free_market");
  const [subTab, setSubTab] = useState<SubTab>("equilibrium");
  const [subPlatform, setSubPlatform] = useState("uber");

  const [meta, setMeta] = useState<CompetitiveMeta | null>(null);
  const [eq, setEq] = useState<EquilibriumResponse | null>(null);
  const [regImpact, setRegImpact] = useState<RegulationImpactResponse | null>(null);
  const [subAnalysis, setSubAnalysis] = useState<SubscriptionAnalysis | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.competitiveMeta().then(setMeta).catch(() => {});
  }, []);

  useEffect(() => {
    if (subTab !== "equilibrium") return;
    setLoading(true);
    api.equilibrium(city, regulation)
      .then(setEq)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [city, regulation, subTab]);

  useEffect(() => {
    if (subTab !== "regulation") return;
    setLoading(true);
    api.regulationImpact(city)
      .then(setRegImpact)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [city, subTab]);

  useEffect(() => {
    if (subTab !== "subscriptions") return;
    setLoading(true);
    api.subscriptionAnalysis(city, subPlatform)
      .then(setSubAnalysis)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [city, subPlatform, subTab]);

  const regulations = meta?.regulations ?? {};

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <select className="field max-w-[160px]" value={city} onChange={(e) => setCity(e.target.value)}>
          {CITIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>

        {subTab === "equilibrium" && (
          <select className="field max-w-[180px]" value={regulation} onChange={(e) => setRegulation(e.target.value)}>
            {Object.entries(regulations).map(([id, r]) => (
              <option key={id} value={id}>{r.name}</option>
            ))}
          </select>
        )}

        {subTab === "subscriptions" && (
          <select className="field max-w-[180px]" value={subPlatform} onChange={(e) => setSubPlatform(e.target.value)}>
            <option value="uber">Uber</option>
            <option value="lyft">Lyft</option>
            <option value="waymo">Waymo</option>
            <option value="tesla">Tesla</option>
          </select>
        )}
      </div>

      {/* Sub-tabs — pill style */}
      <div className="flex gap-1 rounded-lg bg-tesla-panel2/60 p-1">
        {([
          ["equilibrium", "Nash Equilibrium"],
          ["regulation", "Regulatory Impact"],
          ["subscriptions", "Subscriptions"],
        ] as [SubTab, string][]).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSubTab(id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-all duration-150 ${
              subTab === id
                ? "bg-tesla-red/15 text-tesla-text ring-1 ring-tesla-red/20"
                : "text-tesla-muted hover:bg-tesla-panel3 hover:text-tesla-text"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && <Loading />}

      {!loading && subTab === "equilibrium" && eq && <EquilibriumView data={eq} />}
      {!loading && subTab === "regulation" && regImpact && <RegulationView data={regImpact} />}
      {!loading && subTab === "subscriptions" && subAnalysis && <SubscriptionView data={subAnalysis} />}
    </div>
  );
}

function EquilibriumView({ data }: { data: EquilibriumResponse }) {
  const platforms = Object.values(data.equilibrium);
  const initialPlatforms = Object.values(data.initial);
  const totalTrips = platforms.reduce((s, p) => s + p.trips, 0);

  return (
    <div className="space-y-5">
      {data.regulation && (
        <div className="stat-card !py-2.5">
          <span className="font-semibold text-tesla-text">{data.regulation.name}:</span>{" "}
          <span className="text-xs text-tesla-muted">{data.regulation.description}</span>
          {!data.regulation.av_permitted && (
            <span className="ml-2 rounded-md bg-tesla-red/15 px-1.5 py-0.5 text-[10px] font-semibold text-tesla-red ring-1 ring-tesla-red/20">
              AVs BANNED
            </span>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 text-xs text-tesla-muted">
        <span className={`inline-block h-2 w-2 rounded-full ${data.converged ? "bg-emerald-400" : "bg-amber-400"} shadow-glow-sm`} />
        {data.converged ? "Converged" : "Not converged"} in {data.iterations} iterations
      </div>

      <div className="flex flex-wrap items-center gap-6">
        <MarketShareRing platforms={platforms} />
        <div className="flex-1 space-y-1.5">
          {platforms.map((p) => (
            <div key={p.platform_id} className="flex items-center gap-2">
              <span
                className="inline-block h-3 w-3 rounded-sm"
                style={{ background: PLATFORM_COLORS[p.platform_id] ?? "#888" }}
              />
              <span className="w-28 text-sm font-medium text-tesla-text">{p.platform_name}</span>
              <span className="font-mono text-sm text-tesla-muted">{fmtPct(p.market_share)}</span>
              <span className="text-xs text-tesla-border-light">|</span>
              <span className="font-mono text-sm text-tesla-muted">{Math.round(p.trips).toLocaleString()} trips</span>
            </div>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-tesla-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gradient-to-r from-tesla-panel2 to-tesla-panel3 text-left text-xs uppercase tracking-wide text-tesla-muted">
              <th className="py-2.5 pr-4 pl-4">Platform</th>
              <th className="py-2.5 px-3">Share</th>
              <th className="py-2.5 px-3">Surge</th>
              <th className="py-2.5 px-3">$/mile</th>
              <th className="py-2.5 px-3">Trips</th>
              <th className="py-2.5 px-3">Revenue</th>
              <th className="py-2.5 px-3">Margin</th>
              <th className="py-2.5 px-3">Sub Rev</th>
              <th className="py-2.5 px-3">Total</th>
            </tr>
          </thead>
          <tbody>
            {platforms.map((p) => {
              const ini = data.initial[p.platform_id];
              const marginDelta = ini ? p.total_margin - ini.total_margin : 0;
              return (
                <tr key={p.platform_id} className="table-row-zebra transition-colors duration-100 hover:bg-tesla-panel3/60">
                  <td className={`py-2.5 pr-4 pl-4 font-medium ${PLATFORM_TEXT[p.platform_id] ?? "text-tesla-text"}`}>
                    {p.platform_name}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-tesla-text">{fmtPct(p.market_share)}</td>
                  <td className="py-2.5 px-3 font-mono text-tesla-text">{p.surge_at_eq ?? "—"}×</td>
                  <td className="py-2.5 px-3 font-mono text-tesla-text">${p.price_per_mile.toFixed(2)}</td>
                  <td className="py-2.5 px-3 font-mono text-tesla-text">{Math.round(p.trips).toLocaleString()}</td>
                  <td className="py-2.5 px-3 font-mono text-tesla-text">{fmtUSD(p.revenue)}</td>
                  <td className={`py-2.5 px-3 font-mono ${p.margin < 0 ? "text-tesla-red" : "text-tesla-text"}`}>
                    {fmtUSD(p.margin)}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-tesla-muted">{fmtUSD(p.subscription_revenue)}</td>
                  <td className="py-2.5 px-3 font-mono font-semibold text-tesla-text">
                    {fmtUSD(p.total_margin)}
                    {marginDelta !== 0 && (
                      <span className={`ml-1 text-[10px] ${marginDelta > 0 ? "text-emerald-400" : "text-tesla-red"}`}>
                        {marginDelta > 0 ? "+" : ""}{fmtUSD(marginDelta)}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {data.history.length > 1 && (
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-widest text-tesla-muted">
            Price convergence ($/mile per iteration)
          </h4>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={data.history} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
              <XAxis dataKey="iteration" tick={AXIS} stroke={GRID} />
              <YAxis tick={AXIS} stroke={GRID} tickFormatter={(v) => `$${v.toFixed(1)}`} />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(v: number) => `$${v.toFixed(3)}`}
              />
              {platforms.map((p) => (
                <Line
                  key={p.platform_id}
                  type="monotone"
                  dataKey={`prices.${p.platform_id}`}
                  name={p.platform_name}
                  stroke={PLATFORM_COLORS[p.platform_id] ?? "#888"}
                  strokeWidth={2}
                  dot={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function RegulationView({ data }: { data: RegulationImpactResponse }) {
  const regIds = Object.keys(data.scenarios);
  const allPlatformIds = new Set<string>();
  for (const s of Object.values(data.scenarios)) {
    for (const pid of Object.keys(s.platforms)) allPlatformIds.add(pid);
  }
  const platformIds = Array.from(allPlatformIds);

  const chartData = regIds.map((rid) => {
    const s = data.scenarios[rid];
    const row: Record<string, number | string> = { name: s.regulation.name };
    for (const pid of platformIds) {
      row[pid] = s.platforms[pid]?.total_margin ?? 0;
    }
    return row;
  });

  return (
    <div className="space-y-5">
      <p className="text-xs leading-relaxed text-tesla-muted">
        How each regulatory regime reshapes platform economics at Nash equilibrium.
        Platforms banned under a regulation are excluded from that scenario.
      </p>

      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
          <XAxis dataKey="name" tick={AXIS} stroke={GRID} />
          <YAxis tick={AXIS} stroke={GRID} tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(v: number, name: string) => [fmtUSD(v), name]}
          />
          {platformIds.map((pid) => (
            <Bar key={pid} dataKey={pid} name={PLATFORMS_LABEL[pid] ?? pid} fill={PLATFORM_COLORS[pid] ?? "#888"} radius={[3, 3, 0, 0]} />
          ))}
        </BarChart>
      </ResponsiveContainer>

      <div className="overflow-x-auto rounded-xl border border-tesla-border">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-gradient-to-r from-tesla-panel2 to-tesla-panel3 text-left uppercase tracking-wide text-tesla-muted">
              <th className="py-2.5 pr-3 pl-4">Regulation</th>
              <th className="py-2.5 px-2">AV?</th>
              <th className="py-2.5 px-2">Cap</th>
              <th className="py-2.5 px-2">Floor</th>
              {platformIds.map((pid) => (
                <th key={pid} className={`py-2.5 px-2 ${PLATFORM_TEXT[pid] ?? ""}`}>
                  {PLATFORMS_LABEL[pid] ?? pid}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {regIds.map((rid) => {
              const s = data.scenarios[rid];
              const reg = s.regulation;
              return (
                <tr key={rid} className="table-row-zebra transition-colors duration-100 hover:bg-tesla-panel3/60">
                  <td className="py-2.5 pr-3 pl-4 font-medium text-tesla-text">{reg.name}</td>
                  <td className="py-2.5 px-2 text-tesla-muted">{reg.av_permitted ? "Yes" : "No"}</td>
                  <td className="py-2.5 px-2 font-mono text-tesla-muted">{reg.surge_cap > 0 ? `${reg.surge_cap}×` : "—"}</td>
                  <td className="py-2.5 px-2 font-mono text-tesla-muted">{reg.price_floor_per_mile > 0 ? `$${reg.price_floor_per_mile.toFixed(2)}` : "—"}</td>
                  {platformIds.map((pid) => {
                    const pe = s.platforms[pid];
                    if (!pe) return <td key={pid} className="py-2.5 px-2 italic text-tesla-muted">banned</td>;
                    return (
                      <td key={pid} className={`py-2.5 px-2 font-mono ${pe.total_margin < 0 ? "text-tesla-red" : "text-tesla-text"}`}>
                        {fmtUSD(pe.total_margin)}
                        <span className="ml-1 text-tesla-muted">({fmtPct(pe.market_share)})</span>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {regIds.map((rid) => {
          const reg = data.scenarios[rid].regulation;
          return (
            <div key={rid} className="stat-card">
              <div className="text-sm font-semibold text-tesla-text">{reg.name}</div>
              <div className="mt-1 text-[11px] leading-relaxed text-tesla-muted">{reg.description}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {reg.surge_cap > 0 && <RegChip>Cap {reg.surge_cap}×</RegChip>}
                {reg.price_floor_per_mile > 0 && <RegChip>Floor ${reg.price_floor_per_mile}</RegChip>}
                {reg.min_driver_hourly > 0 && <RegChip>Min ${reg.min_driver_hourly}/hr</RegChip>}
                {reg.congestion_surcharge > 0 && <RegChip>+${reg.congestion_surcharge}/trip</RegChip>}
                {!reg.av_permitted && <RegChip red>No AVs</RegChip>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SubscriptionView({ data }: { data: SubscriptionAnalysis }) {
  const sub = data.subscription;

  return (
    <div className="space-y-5">
      <div className="stat-card !py-3">
        <div className="flex items-center gap-3">
          <span
            className="inline-block h-4 w-4 rounded"
            style={{ background: PLATFORM_COLORS[data.platform.id] ?? "#888" }}
          />
          <span className="text-base font-semibold text-tesla-text">{sub.name}</span>
          <span className="chip">${sub.monthly_price}/mo</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-4">
          <InlineStat label="Fare discount" value={fmtPct(sub.fare_discount)} />
          <InlineStat label="Adoption rate" value={fmtPct(sub.adoption_rate)} />
          <InlineStat label="Avg trips/mo" value={sub.avg_trips_per_month.toString()} />
          <InlineStat label="Priority" value={sub.priority_matching ? "Yes" : "No"} />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <StatCard label="Avg fare" value={`$${data.avg_fare.toFixed(2)}`} />
        <StatCard label="Discount/trip" value={`$${data.discount_per_trip.toFixed(2)}`} />
        <StatCard
          label="Breakeven trips/mo"
          value={data.breakeven_trips.toFixed(1)}
          highlight={data.breakeven_trips > sub.avg_trips_per_month}
        />
      </div>

      <div>
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-widest text-tesla-muted">
          Rider ROI by trip frequency
        </h4>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={data.trip_roi} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
            <XAxis dataKey="trips_per_month" tick={AXIS} stroke={GRID} label={{ value: "trips/mo", position: "insideBottom", offset: -2, ...AXIS }} />
            <YAxis tick={AXIS} stroke={GRID} tickFormatter={(v) => `$${v.toFixed(0)}`} />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(v: number, name: string) => [
                name === "platform_net" ? `$${v.toFixed(2)}` : `$${v.toFixed(2)}`,
                name === "platform_net" ? "Platform net" : "Rider savings",
              ]}
            />
            <Bar dataKey="rider_savings" name="Rider savings" radius={[3, 3, 0, 0]}>
              {data.trip_roi.map((row, i) => (
                <Cell
                  key={i}
                  fill={row.rider_savings > sub.monthly_price ? "#34D399" : "#38BDF8"}
                />
              ))}
            </Bar>
            <Bar dataKey="platform_net" name="Platform net" fill="#E82127" opacity={0.7} radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        <p className="mt-1.5 text-[10px] text-tesla-muted">
          Green bars = rider saves more than ${sub.monthly_price}/mo subscription cost (breakeven at {data.breakeven_trips.toFixed(0)} trips)
        </p>
      </div>

      <div>
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-widest text-tesla-muted">
          Subscriber lifetime value by churn rate
        </h4>
        <div className="overflow-x-auto rounded-xl border border-tesla-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gradient-to-r from-tesla-panel2 to-tesla-panel3 text-left text-xs uppercase tracking-wide text-tesla-muted">
                <th className="py-2.5 pr-3 pl-4">Monthly churn</th>
                <th className="py-2.5 px-3">Avg lifetime</th>
                <th className="py-2.5 px-3">Sub revenue</th>
                <th className="py-2.5 px-3">Discount cost</th>
                <th className="py-2.5 px-3">Net LTV</th>
              </tr>
            </thead>
            <tbody>
              {data.ltv_analysis.map((row) => (
                <tr key={row.monthly_churn} className="table-row-zebra transition-colors duration-100 hover:bg-tesla-panel3/60">
                  <td className="py-2.5 pr-3 pl-4 font-mono text-tesla-text">{fmtPct(row.monthly_churn)}</td>
                  <td className="py-2.5 px-3 font-mono text-tesla-muted">{row.avg_lifetime_months} mo</td>
                  <td className="py-2.5 px-3 font-mono text-tesla-text">{fmtUSD(row.total_sub_revenue)}</td>
                  <td className="py-2.5 px-3 font-mono text-tesla-red">{fmtUSD(row.total_discount_cost)}</td>
                  <td className={`py-2.5 px-3 font-mono font-semibold ${row.net_ltv < 0 ? "text-tesla-red" : "text-emerald-400"}`}>
                    {fmtUSD(row.net_ltv)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const PLATFORMS_LABEL: Record<string, string> = {
  tesla: "Tesla",
  uber: "Uber",
  waymo: "Waymo",
  lyft: "Lyft",
};

function MarketShareRing({ platforms }: { platforms: PlatformEquilibrium[] }) {
  const total = platforms.reduce((s, p) => s + p.market_share, 0);
  let cumulative = 0;
  const segments = platforms.map((p) => {
    const start = cumulative;
    cumulative += p.market_share / total;
    return { ...p, start, end: cumulative };
  });

  const size = 110;
  const r = 42;
  const stroke = 14;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {segments.map((seg) => {
        const startAngle = seg.start * 2 * Math.PI - Math.PI / 2;
        const endAngle = seg.end * 2 * Math.PI - Math.PI / 2;
        const cx = size / 2;
        const cy = size / 2;
        const x1 = cx + r * Math.cos(startAngle);
        const y1 = cy + r * Math.sin(startAngle);
        const x2 = cx + r * Math.cos(endAngle);
        const y2 = cy + r * Math.sin(endAngle);
        const largeArc = seg.end - seg.start > 0.5 ? 1 : 0;
        return (
          <path
            key={seg.platform_id}
            d={`M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`}
            fill="none"
            stroke={PLATFORM_COLORS[seg.platform_id] ?? "#888"}
            strokeWidth={stroke}
            strokeLinecap="butt"
          />
        );
      })}
      <text x={size / 2} y={size / 2 - 4} textAnchor="middle" fill="#E8EAED" fontSize={14} fontWeight={700}>
        {platforms.length}
      </text>
      <text x={size / 2} y={size / 2 + 12} textAnchor="middle" fill="#7D8694" fontSize={10}>
        platforms
      </text>
    </svg>
  );
}

function RegChip({ children, red }: { children: React.ReactNode; red?: boolean }) {
  return (
    <span
      className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
        red
          ? "bg-tesla-red/15 text-tesla-red ring-1 ring-tesla-red/20"
          : "bg-tesla-border/50 text-tesla-muted"
      }`}
    >
      {children}
    </span>
  );
}

function InlineStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-[10px] uppercase tracking-wide text-tesla-muted">{label}</span>
      <span className="ml-1.5 font-mono text-sm text-tesla-text">{value}</span>
    </div>
  );
}

function StatCard({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="stat-card">
      <div className="text-[10px] uppercase tracking-widest text-tesla-muted">{label}</div>
      <div className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${highlight ? "text-amber-400" : "text-tesla-text"}`}>
        {value}
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div className="flex h-48 items-center justify-center">
      <div className="flex items-center gap-2 text-sm text-tesla-muted">
        <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-tesla-muted border-t-transparent" />
        Computing equilibrium…
      </div>
    </div>
  );
}
