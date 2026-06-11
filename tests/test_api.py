"""Integration tests for the FastAPI serverless app via TestClient."""

from fastapi.testclient import TestClient

import index

client = TestClient(index.app)

SCN = {
    "name": "Fleet Baseline", "base_price_per_mile": 1.2, "avg_trip_miles": 5.0,
    "surge_min": 1.0, "surge_max": 2.2, "fleet_availability": 70,
    "demand_index": 1.0, "zone_type": "Downtown", "time_slot": "Morning Peak",
}


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_meta_lists_enums():
    m = client.get("/api/meta").json()
    assert "Downtown" in m["zones"]
    assert "Morning Peak" in m["time_slots"]


def test_simulate_returns_results_and_winners():
    r = client.post("/api/simulate", json={"scenarios": [SCN]})
    assert r.status_code == 200
    body = r.json()
    assert len(body["results"]) == 1
    assert "platform_margin" in body["winners"]


def test_simulate_rejects_empty():
    assert client.post("/api/simulate", json={"scenarios": []}).status_code == 422


def test_simulate_rejects_too_many():
    assert client.post("/api/simulate", json={"scenarios": [SCN] * 4}).status_code == 422


def test_sensitivity_shapes():
    r = client.post("/api/sensitivity", json={"scenario": SCN}).json()
    assert len(r["curve"]["surge"]) > 0
    assert len(r["heatmap"]["margin_matrix"]) == len(r["heatmap"]["demand_axis"])


def test_optimize():
    r = client.post("/api/optimize", json={"scenario": SCN, "objective": "platform_margin"}).json()
    assert SCN["surge_min"] <= r["optimal"]["surge_multiplier"] <= SCN["surge_max"]


def test_montecarlo_clamps_runs():
    r = client.post("/api/montecarlo", json={"scenario": SCN, "runs": 999999}).json()
    assert r["runs"] <= 50000
    assert r["platform_margin"]["p10"] <= r["platform_margin"]["p90"]


def test_baseline_and_calibrate():
    b = client.get("/api/baseline").json()
    assert len(b["rows"]) == 28
    c = client.get("/api/calibrate").json()
    assert c["pooled"]["elasticity"] < 0  # demand slopes down


def test_summary_fallback_without_key(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    r = client.post("/api/summary", json={"scenarios": [SCN]}).json()
    assert r["source"] == "fallback"
    assert "margin" in r["summary"].lower()
