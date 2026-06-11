"""Unit tests for the pricing engine — pure economic logic, no web layer."""

import math

import _engine as engine


def make(**kw) -> engine.Scenario:
    base = dict(name="T", base_price_per_mile=1.2, avg_trip_miles=6.0,
                surge_min=1.0, surge_max=3.0, elasticity=-0.8,
                fleet_availability=70.0, time_slot="Morning Peak",
                zone_type="Downtown", demand_index=1.0)
    base.update(kw)
    return engine.Scenario(**base)


# --- Surge selection rules ---------------------------------------------------

def test_high_demand_tight_fleet_maxes_surge():
    assert engine.choose_surge_multiplier(1.5, 50, 1.0, 3.0) == 3.0


def test_low_demand_mins_surge():
    assert engine.choose_surge_multiplier(0.7, 50, 1.0, 3.0) == 1.0


def test_abundant_fleet_mins_surge():
    assert engine.choose_surge_multiplier(1.5, 90, 1.0, 3.0) == 1.0


def test_mid_band_interpolates_within_bounds():
    s = engine.choose_surge_multiplier(1.0, 70, 1.0, 3.0)
    assert 1.0 <= s <= 3.0


# --- Demand / elasticity -----------------------------------------------------

def test_higher_price_reduces_demand():
    base = 1000
    d = engine.adjusted_demand(base, 10.0, 12.0, -0.8)  # +20% price
    # %Δ = 0.2, demand factor = 1 + (-0.8)(0.2) = 0.84
    assert math.isclose(d, base * 0.84, rel_tol=1e-9)


def test_demand_never_negative():
    assert engine.adjusted_demand(1000, 10.0, 50.0, -0.8) == 0.0


def test_no_price_change_keeps_demand():
    assert engine.adjusted_demand(1000, 10.0, 10.0, -0.8) == 1000


# --- Fulfillment constraint --------------------------------------------------

def test_fulfillment_capped_by_fleet():
    # 30% fleet -> 300 capacity, demand 1000 -> 300 trips
    assert engine.fulfillment(1000, 30) == 300


def test_fulfillment_capped_by_demand():
    assert engine.fulfillment(120, 80) == 120


# --- Financial identities ----------------------------------------------------

def test_margin_identity():
    r = engine.simulate_scenario(make(fleet_availability=60, demand_index=1.0))
    expected = (
        r["gross_revenue"]
        - r["owner_earnings"]
        - r["energy_cost"]
        - 0.90 * r["trips_fulfilled"]
    )
    assert math.isclose(r["platform_margin"], expected, rel_tol=1e-9)


def test_owner_earnings_is_share_of_revenue():
    r = engine.simulate_scenario(make(owner_share=0.7))
    assert math.isclose(r["owner_earnings"], r["gross_revenue"] * 0.7, rel_tol=1e-9)


def test_conversion_between_zero_and_one():
    r = engine.simulate_scenario(make())
    assert 0.0 <= r["conversion_rate"] <= 1.0


# --- Optimizer ---------------------------------------------------------------

def test_optimizer_beats_or_matches_auto():
    scn = make(demand_index=1.3, fleet_availability=55, surge_max=2.5)
    out = engine.optimize_surge(scn, "platform_margin")
    # Optimal is the global max over the range, so it must be >= the auto choice.
    assert out["optimal"]["platform_margin"] >= out["auto"]["platform_margin"] - 1e-6
    assert scn.surge_min <= out["optimal"]["surge_multiplier"] <= scn.surge_max


def test_optimizer_curve_length():
    out = engine.optimize_surge(make(), "gross_revenue")
    assert len(out["curve"]["surge"]) == len(out["curve"]["objective_value"]) > 0


# --- Monte Carlo -------------------------------------------------------------

def test_monte_carlo_percentile_ordering():
    mc = engine.monte_carlo(make(fleet_availability=60), runs=5000, seed=1)
    pm = mc["platform_margin"]
    assert pm["p10"] <= pm["p50"] <= pm["p90"]
    assert 0.0 <= mc["prob_negative_margin"] <= 1.0
    assert sum(mc["margin_histogram"]["counts"]) == 5000


def test_monte_carlo_is_deterministic_with_seed():
    a = engine.monte_carlo(make(), runs=3000, seed=7)
    b = engine.monte_carlo(make(), runs=3000, seed=7)
    assert a["platform_margin"]["p50"] == b["platform_margin"]["p50"]


# --- Calibration -------------------------------------------------------------

def test_calibration_recovers_known_elasticity():
    # Build synthetic rows from a known constant-elasticity curve:
    #   q = A * p^elasticity  ->  ln q = ln A + elasticity * ln p
    true_elasticity = -1.3
    rows = []
    for p in [8, 10, 12, 14, 16, 18, 20]:
        q = 5000 * (p ** true_elasticity)
        rows.append({"zone": "Z", "avg_fare": p, "trips": q, "conversion_rate": 1.0})
    out = engine.calibrate_elasticity(rows)
    assert abs(out["pooled"]["elasticity"] - true_elasticity) < 0.05
    assert out["pooled"]["r_squared"] > 0.99


def test_best_scenario_per_metric():
    results = engine.simulate_many([
        make(name="A", demand_index=1.0, fleet_availability=70),
        make(name="B", demand_index=0.6, fleet_availability=90),
    ])
    winners = engine.best_scenario_per_metric(results)
    assert set(winners).issuperset({"platform_margin", "gross_revenue", "conversion_rate"})
