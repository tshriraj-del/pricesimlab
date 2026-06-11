"use client";

import type { Scenario } from "../lib/types";

interface Props {
  scenario: Scenario;
  index: number;
  zones: string[];
  slots: string[];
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
        <span className="text-xs font-semibold text-tesla-text">{display}</span>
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

export default function ScenarioForm({
  scenario,
  index,
  zones,
  slots,
  onChange,
}: Props) {
  const set = <K extends keyof Scenario>(key: K, val: Scenario[K]) =>
    onChange({ ...scenario, [key]: val });

  const accent = ["border-l-tesla-red", "border-l-sky-500", "border-l-amber-500"][
    index % 3
  ];

  return (
    <div className={`panel border-l-4 ${accent} space-y-4`}>
      <input
        className="field text-sm font-semibold"
        value={scenario.name}
        onChange={(e) => set("name", e.target.value)}
        aria-label="Scenario name"
      />

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Base $/mile</label>
          <input
            type="number"
            step={0.05}
            min={0.1}
            className="field"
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
            className="field"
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
          label="Owner share"
          value={scenario.owner_share}
          min={0.4}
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
