"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { api } from "../lib/api";
import { fmtUSD, fmtInt } from "../lib/format";
import type { GeoSnapshotResponse, GeoTimeSeriesResponse } from "../lib/types";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

const GRID = "#232830";
const AXIS = { fill: "#7D8694", fontSize: 11 };
const tooltipStyle = { background: "#1C2028", border: "1px solid #232830", borderRadius: 10, color: "#E8EAED", boxShadow: "0 4px 16px rgba(0,0,0,0.4)" };

const CITIES = [
  { id: "austin", label: "Austin", center: [-97.74, 30.27] },
  { id: "sf", label: "San Francisco", center: [-122.42, 37.77] },
  { id: "dallas", label: "Dallas", center: [-96.80, 32.78] },
  { id: "la", label: "Los Angeles", center: [-118.24, 34.05] },
  { id: "nyc", label: "New York City", center: [-73.97, 40.76] },
  { id: "miami", label: "Miami", center: [-80.19, 25.76] },
];

const PLATFORMS = [
  { id: "tesla", label: "Tesla Robotaxi" },
  { id: "uber", label: "Uber" },
  { id: "waymo", label: "Waymo" },
  { id: "lyft", label: "Lyft" },
];

const COLOR_MODES = [
  { id: "surge", label: "Surge multiplier" },
  { id: "demand", label: "Demand" },
  { id: "margin", label: "Margin" },
  { id: "trips", label: "Trips" },
];

function surgeColor(surge: number, min: number, max: number): string {
  const t = Math.max(0, Math.min(1, (surge - min) / (max - min || 1)));
  const r = Math.round(t < 0.5 ? t * 2 * 255 : 255);
  const g = Math.round(t < 0.5 ? 255 : (1 - (t - 0.5) * 2) * 255);
  return `rgb(${r}, ${g}, 40)`;
}

function metricColor(val: number, min: number, max: number): string {
  const t = Math.max(0, Math.min(1, (val - min) / (max - min || 1)));
  const r = Math.round(30 + (1 - t) * 20);
  const g = Math.round(80 + t * 175);
  const b = Math.round(255 - t * 155);
  return `rgb(${r}, ${g}, ${b})`;
}

export default function SurgeMapPanel() {
  const [city, setCity] = useState("austin");
  const [platform, setPlatform] = useState("tesla");
  const [hour, setHour] = useState(18);
  const [colorMode, setColorMode] = useState("surge");
  const [playing, setPlaying] = useState(false);

  const [snapshot, setSnapshot] = useState<GeoSnapshotResponse | null>(null);
  const [timeSeries, setTimeSeries] = useState<GeoTimeSeriesResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [hoveredHex, setHoveredHex] = useState<Record<string, number> | null>(null);

  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const mapLoaded = useRef(false);
  const playRef = useRef(false);

  const fetchSnapshot = useCallback(async (h: number) => {
    setLoading(true);
    try {
      const [snap, ts] = await Promise.all([
        api.geoSnapshot(city, platform, h),
        timeSeries ? Promise.resolve(timeSeries) : api.geoTimeSeries(city, platform),
      ]);
      setSnapshot(snap);
      if (!timeSeries) setTimeSeries(ts);
    } catch {
      // API might not be running
    } finally {
      setLoading(false);
    }
  }, [city, platform, timeSeries]);

  useEffect(() => {
    setTimeSeries(null);
    setSnapshot(null);
    fetchSnapshot(hour);
  }, [city, platform]);

  useEffect(() => {
    fetchSnapshot(hour);
  }, [hour]);

  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return;

    let cancelled = false;

    import("maplibre-gl").then((maplibregl) => {
      if (cancelled || !mapContainer.current) return;

      const Map = maplibregl.Map || maplibregl.default?.Map;
      const map = new Map({
        container: mapContainer.current,
        style: {
          version: 8,
          sources: {
            osm: {
              type: "raster",
              tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
              tileSize: 256,
              attribution: "&copy; OpenStreetMap",
            },
          },
          layers: [
            {
              id: "osm",
              type: "raster",
              source: "osm",
              paint: { "raster-saturation": -0.8, "raster-brightness-max": 0.35 },
            },
          ],
        },
        center: [-97.74, 30.27],
        zoom: 11,
      });

      map.on("load", () => {
        mapLoaded.current = true;

        map.addSource("hexes", {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });

        map.addLayer({
          id: "hex-fill",
          type: "fill",
          source: "hexes",
          paint: {
            "fill-color": ["get", "color"],
            "fill-opacity": 0.65,
          },
        });

        map.addLayer({
          id: "hex-outline",
          type: "line",
          source: "hexes",
          paint: {
            "line-color": "#ffffff",
            "line-width": 0.3,
            "line-opacity": 0.3,
          },
        });

        map.on("mousemove", "hex-fill", (e) => {
          if (e.features && e.features.length > 0) {
            map.getCanvas().style.cursor = "pointer";
            setHoveredHex(e.features[0].properties as Record<string, number>);
          }
        });
        map.on("mouseleave", "hex-fill", () => {
          map.getCanvas().style.cursor = "";
          setHoveredHex(null);
        });
      });

      mapRef.current = map;
    });

    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const cityData = CITIES.find((c) => c.id === city);
    if (mapRef.current && cityData) {
      mapRef.current.flyTo({ center: cityData.center as [number, number], zoom: 11, duration: 1200 });
    }
  }, [city]);

  useEffect(() => {
    if (!mapRef.current || !mapLoaded.current || !snapshot) return;

    const source = mapRef.current.getSource("hexes") as maplibregl.GeoJSONSource | undefined;
    if (!source) return;

    const values = snapshot.features.map((f) => {
      const p = f.properties;
      if (colorMode === "surge") return p.surge;
      if (colorMode === "demand") return p.demand;
      if (colorMode === "margin") return p.margin;
      return p.trips;
    });
    const min = Math.min(...values);
    const max = Math.max(...values);

    const colorFn = colorMode === "surge" ? surgeColor : metricColor;

    const colored = {
      type: "FeatureCollection" as const,
      features: snapshot.features.map((f, i) => ({
        ...f,
        properties: {
          ...f.properties,
          color: colorFn(values[i], min, max),
        },
      })),
    };

    source.setData(colored);
  }, [snapshot, colorMode]);

  useEffect(() => {
    playRef.current = playing;
    if (!playing) return;

    const interval = setInterval(() => {
      if (!playRef.current) return;
      setHour((h) => (h + 1) % 24);
    }, 1200);

    return () => clearInterval(interval);
  }, [playing]);

  const summary = snapshot?.summary;

  return (
    <div className="space-y-4">
      {/* Controls row */}
      <div className="flex flex-wrap items-center gap-3">
        <select className="field max-w-[160px]" value={city} onChange={(e) => setCity(e.target.value)}>
          {CITIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <select className="field max-w-[160px]" value={platform} onChange={(e) => setPlatform(e.target.value)}>
          {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <select className="field max-w-[160px]" value={colorMode} onChange={(e) => setColorMode(e.target.value)}>
          {COLOR_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </div>

      {/* Hour slider + play */}
      <div className="flex items-center gap-3">
        <button
          className="btn-ghost h-8 w-8 !p-0 text-base"
          onClick={() => setPlaying(!playing)}
        >
          {playing ? "||" : "▶"}
        </button>
        <input
          type="range"
          min={0}
          max={23}
          value={hour}
          onChange={(e) => { setPlaying(false); setHour(parseInt(e.target.value)); }}
          className="flex-1"
        />
        <span className="w-14 text-right font-mono text-sm font-semibold text-tesla-text">
          {hour.toString().padStart(2, "0")}:00
        </span>
      </div>

      {/* Map */}
      <div className="relative overflow-hidden rounded-xl border border-tesla-border">
        <div ref={mapContainer} style={{ height: 420 }} />

        {/* Hex tooltip */}
        {hoveredHex && (
          <div className="absolute left-3 top-3 rounded-xl border border-tesla-border bg-tesla-panel/90 px-3 py-2 text-xs shadow-card backdrop-blur-sm">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1">
              <span className="text-tesla-muted">Demand</span>
              <span className="text-right font-mono text-tesla-text">{Number(hoveredHex.demand).toFixed(1)}</span>
              <span className="text-tesla-muted">Fleet</span>
              <span className="text-right font-mono text-tesla-text">{Number(hoveredHex.fleet).toFixed(1)}</span>
              <span className="text-tesla-muted">Surge</span>
              <span className="text-right font-mono text-tesla-text">{Number(hoveredHex.surge).toFixed(2)}×</span>
              <span className="text-tesla-muted">Trips</span>
              <span className="text-right font-mono text-tesla-text">{Number(hoveredHex.trips).toFixed(0)}</span>
              <span className="text-tesla-muted">Revenue</span>
              <span className="text-right font-mono text-tesla-text">${Number(hoveredHex.revenue).toFixed(0)}</span>
              <span className="text-tesla-muted">Margin</span>
              <span className="text-right font-mono text-tesla-text">${Number(hoveredHex.margin).toFixed(0)}</span>
            </div>
          </div>
        )}

        {/* Color legend */}
        <div className="absolute bottom-3 right-3 flex items-center gap-1 rounded-lg border border-tesla-border bg-tesla-panel/90 px-2 py-1 text-[10px] text-tesla-muted shadow-card backdrop-blur-sm">
          <span>Low</span>
          <span
            className="inline-block h-2.5 w-20 rounded-sm"
            style={{
              background:
                colorMode === "surge"
                  ? "linear-gradient(90deg, rgb(0,255,40), rgb(255,255,40), rgb(255,0,40))"
                  : "linear-gradient(90deg, rgb(50,80,255), rgb(30,180,180), rgb(30,255,100))",
            }}
          />
          <span>High</span>
        </div>

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm">
            <div className="flex items-center gap-2 text-sm text-tesla-muted">
              <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-tesla-muted border-t-transparent" />
              Loading hexes…
            </div>
          </div>
        )}
      </div>

      {/* Summary stats */}
      {summary && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          <Stat label="Hexes" value={fmtInt(summary.n_hexes)} />
          <Stat label="Total trips" value={fmtInt(summary.total_trips)} />
          <Stat label="Revenue" value={fmtUSD(summary.total_revenue)} />
          <Stat label="Margin" value={fmtUSD(summary.total_margin)} highlight={summary.total_margin < 0} />
          <Stat label="Avg surge" value={`${summary.avg_surge}×`} />
          <Stat label="Max surge" value={`${summary.max_surge}×`} />
        </div>
      )}

      {/* Time series chart */}
      {timeSeries && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-tesla-text">
            24-hour revenue & surge — {PLATFORMS.find((p) => p.id === platform)?.label} in {CITIES.find((c) => c.id === city)?.label}
          </h3>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart
              data={timeSeries.hourly}
              margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
            >
              <CartesianGrid stroke={GRID} strokeDasharray="3 3" />
              <XAxis
                dataKey="hour"
                tick={AXIS}
                stroke={GRID}
                tickFormatter={(v) => `${v}:00`}
              />
              <YAxis
                yAxisId="rev"
                tick={AXIS}
                stroke={GRID}
                tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
              />
              <YAxis
                yAxisId="surge"
                orientation="right"
                tick={AXIS}
                stroke={GRID}
                domain={[1, "auto"]}
                tickFormatter={(v) => `${v}×`}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                labelFormatter={(v) => `${v}:00`}
                formatter={(v: number, name: string) =>
                  name === "avg_surge" ? `${v}×` : fmtUSD(v)
                }
              />
              <Line
                yAxisId="rev"
                type="monotone"
                dataKey="total_revenue"
                name="Revenue"
                stroke="#E82127"
                strokeWidth={2}
                dot={false}
              />
              <Line
                yAxisId="rev"
                type="monotone"
                dataKey="total_margin"
                name="Margin"
                stroke="#22C55E"
                strokeWidth={2}
                dot={false}
              />
              <Line
                yAxisId="surge"
                type="monotone"
                dataKey="avg_surge"
                name="avg_surge"
                stroke="#F59E0B"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="stat-card">
      <div className="text-[10px] uppercase tracking-widest text-tesla-muted">{label}</div>
      <div className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${highlight ? "text-tesla-red" : "text-tesla-text"}`}>
        {value}
      </div>
    </div>
  );
}
