"use client";

import type { Scenario, PlatformProfile, CityProfile } from "../lib/types";
import { SUPPLY_MODEL_LABELS } from "../lib/format";

interface Props {
  scenario: Scenario;
  index: number;
  zones: string[];
  slots: string[];
  platforms: Record<string, PlatformProfile>;
  cities: Record<string, CityProfile>;
  onChange: (next: Scenario) => void;
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <label className="label mb-0">{label}</label>
        <span className="font-mono text-xs font-semibold text-tesla-text">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="mt-1 w-full"
      />
    </div>
  );
}

function applyPreset(
  scenario: Scenario,
  platformId: string,
  cityId: string,
  platforms: Record<string, PlatformProfile>,
  cities: Record<string, CityProfile>,
): Scenario {
  const plat = platforms[platformId];
  const city = cities[cityId];
  if (!plat || !city) return { ...scenario, platform: platformId, city: cityId };

  const effectiveSurgeMax = city.surge_cap > 0
    ? Math.min(plat.surge_max, city.surge_cap)
    : plat.surge_max;

  return {
    ...scenario,
    name: `${plat.name} — ${city.name}`,
    platform: platformId,
    city: cityId,
    base_price_per_mile: Math.round(plat.base_price_per_mile * city.base_price_multiplier * 100) / 100,
    avg_trip_miles: city.avg_trip_miles,
    energy_cost_per_mile: city.energy_cost_per_mile,
    fixed_cost_per_trip: city.fixed_cost_per_trip,
    owner_share: plat.owner_share,
    surge_min: plat.surge_min,
    surge_max: effectiveSurgeMax,
    elasticity: plat.elasticity,
    demand_index: city.demand_multiplier,
  };
}

export default function ScenarioForm({
  scenario,
  index,
  zones,
  slots,
  platforms,
  cities,
  onChange,
}: Props) {
  const set = <K extends keyof Scenario>(key: K, val: Scenario[K]) =>
    onChange({ ...scenario, [key]: val });

  const accent = ["border-l-tesla-red", "border-l-sky-500", "border-l-amber-500"][
    index % 3
  ];

  const currentPlatform = platforms[scenario.platform];
  const currentCity = cities[scenario.city];

  return (
    <div className={`panel border-l-4 ${accent} space-y-4 transition-shadow duration-200 hover:shadow-card-hover`}>
      <input
        className="field text-sm font-semibold"
        value={scenario.name}
        onChange={(e) => set("name", e.target.value)}
        aria-label="Scenario name"
      />

      {/* Platform & City selectors */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Platform</label>
          <select
            className="field"
            value={scenario.platform}
            onChange={(e) => {
              const next = applyPreset(scenario, e.target.value, scenario.city, platforms, cities);
              onChange(next);
            }}
          >
            <option value="">Custom</option>
            {Object.values(platforms).map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">City</label>
          <select
            className="field"
            value={scenario.city}
            onChange={(e) => {
              const next = applyPreset(scenario, scenario.platform, e.target.value, platforms, cities);
              onChange(next);
            }}
          >
            <option value="">Custom</option>
            {Object.values(cities).map((c) => (
              <option key={c.id} value={c.id}>{c.name}, {c.state}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Platform info chip */}
      {currentPlatform && (
        <div className="flex flex-wrap gap-1.5">
          <span className="chip">
            {currentPlatform.has_driver ? "Human drivers" : "Autonomous"}
          </span>
          <span className="chip">
            {SUPPLY_MODEL_LABELS[currentPlatform.supply_model] ?? currentPlatform.supply_model}
          </span>
          {currentCity?.surge_cap > 0 && (
            <span className="chip border-tesla-amber text-tesla-amber">
              Surge cap {currentCity.surge_cap}×
            </span>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Base $/mile</label>
          <input
            type="number"
            step={0.05}
            min={0.1}
            className="field font-mono"
            value={scenario.base_price_per_mile}
            onChange={(e) =>
              set("base_price_per_mile", parseFloat(e.target.value) || 0)
            }
          />
        </div>
        <div>
          <label className="label">Avg trip miles</label>
          <input
            type="number"
            step={0.5}
            min={0.5}
            className="field font-mono"
            value={scenario.avg_trip_miles}
            onChange={(e) =>
              set("avg_trip_miles", parseFloat(e.target.value) || 0)
            }
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Zone</label>
          <select
            className="field"
            value={scenario.zone_type}
            onChange={(e) => set("zone_type", e.target.value)}
          >
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Time slot</label>
          <select
            className="field"
            value={scenario.time_slot}
            onChange={(e) => set("time_slot", e.target.value)}
          >
            {slots.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Slider
          label="Surge min"
          value={scenario.surge_min}
          min={1}
          max={3}
          step={0.1}
          display={`${scenario.surge_min.toFixed(1)}×`}
          onChange={(v) => set("surge_min", Math.min(v, scenario.surge_max))}
        />
        <Slider
          label="Surge max"
          value={scenario.surge_max}
          min={1}
          max={3}
          step={0.1}
          display={`${scenario.surge_max.toFixed(1)}×`}
          onChange={(v) => set("surge_max", Math.max(v, scenario.surge_min))}
        />
        <Slider
          label="Elasticity"
          value={scenario.elasticity}
          min={-2}
          max={-0.1}
          step={0.1}
          display={scenario.elasticity.toFixed(1)}
          onChange={(v) => set("elasticity", v)}
        />
        <Slider
          label="Demand index"
          value={scenario.demand_index}
          min={0.5}
          max={2}
          step={0.05}
          display={scenario.demand_index.toFixed(2)}
          onChange={(v) => set("demand_index", v)}
        />
        <Slider
          label="Fleet online"
          value={scenario.fleet_availability}
          min={0}
          max={100}
          step={1}
          display={`${scenario.fleet_availability.toFixed(0)}%`}
          onChange={(v) => set("fleet_availability", v)}
        />
        <Slider
          label={scenario.platform === "waymo" ? "Maint. reserve" : "Supply share"}
          value={scenario.owner_share}
          min={0}
          max={0.9}
          step={0.01}
          display={`${(scenario.owner_share * 100).toFixed(0)}%`}
          onChange={(v) => set("owner_share", v)}
        />
        <Slider
          label="Energy $/mile"
          value={scenario.energy_cost_per_mile}
          min={0}
          max={0.2}
          step={0.005}
          display={`$${scenario.energy_cost_per_mile.toFixed(3)}`}
          onChange={(v) => set("energy_cost_per_mile", v)}
        />
        <Slider
          label="Fixed cost/trip"
          value={scenario.fixed_cost_per_trip}
          min={0}
          max={5}
          step={0.1}
          display={`$${scenario.fixed_cost_per_trip.toFixed(2)}`}
          onChange={(v) => set("fixed_cost_per_trip", v)}
        />
      </div>
    </div>
  );
}
