"""
_llm.py — Anthropic Claude integration for plain-English scenario summaries.

Runs server-side (inside the Vercel Python function) so the ANTHROPIC_API_KEY is
never exposed to the browser. All API errors are handled gracefully: on any
failure we return a deterministic local summary derived from the same numbers, so
the product never shows a broken state.
"""

import os
import json
from typing import Dict, List

MODEL = "claude-sonnet-4-20250514"
HEALTHY_OWNER_SHARE = 0.65


def build_prompt(results: List[Dict]) -> str:
    """Embed the full numeric output as structured JSON plus analysis instructions."""
    structured = [{
        "scenario": r["name"],
        "surge_multiplier": round(r["surge_multiplier"], 2),
        "effective_price_per_mile": round(r["effective_price_per_mile"], 2),
        "effective_fare": round(r["effective_fare"], 2),
        "trips_fulfilled": round(r["trips_fulfilled"], 1),
        "conversion_rate": round(r["conversion_rate"], 4),
        "fleet_utilization": round(r["fleet_utilization"], 4),
        "gross_revenue": round(r["gross_revenue"], 2),
        "energy_cost": round(r["energy_cost"], 2),
        "owner_earnings": round(r["owner_earnings"], 2),
        "platform_margin": round(r["platform_margin"], 2),
        "owner_share_of_revenue": round(r["owner_share_of_revenue"], 4),
    } for r in results]

    context_json = json.dumps(structured, indent=2)
    return (
        "You are a senior pricing strategist on the Tesla Robotaxi network team. "
        "Below is the structured numeric output of a dynamic-pricing simulation "
        "across one or more scenarios for the autonomous ride network. Write a "
        "concise 3-5 sentence plain-English summary for a product manager that:\n"
        "1. Identifies which scenario performs best and why (cite actual numbers: "
        "platform margin, revenue, conversion, fleet utilization).\n"
        f"2. Flags any scenario where fleet-owner payouts fall below "
        f"{int(HEALTHY_OWNER_SHARE * 100)}% of gross revenue "
        f"(owner_share_of_revenue < {HEALTHY_OWNER_SHARE}) — warn that owners may "
        "pull vehicles from the network (supply churn).\n"
        "3. For each scenario, recommends one of: DEPLOY, ITERATE, or DISCARD.\n"
        "4. Surfaces any supply-demand imbalance (e.g. high surge with low "
        "conversion = riders priced out; fleet utilization near 100% with unmet "
        "demand = fleet shortage).\n\n"
        "Be direct and specific. Write flowing prose, no bullet points.\n\n"
        f"SIMULATION RESULTS (JSON):\n{context_json}"
    )


def fallback_summary(results: List[Dict]) -> str:
    """Rules-based local summary; guarantees useful output with no API access."""
    if not results:
        return "No scenarios available to summarize."

    best = max(results, key=lambda r: r["platform_margin"])
    lines = [
        f"Best scenario by platform margin is '{best['name']}' "
        f"(${best['platform_margin']:,.0f} margin, ${best['gross_revenue']:,.0f} "
        f"revenue, {best['conversion_rate']:.1%} conversion, "
        f"{best['fleet_utilization']:.0%} fleet utilization)."
    ]
    for r in results:
        flags = []
        if not r["owner_health_ok"]:
            flags.append(
                f"owner payout {r['owner_share_of_revenue']:.0%} is below the "
                f"healthy {int(HEALTHY_OWNER_SHARE * 100)}% threshold (supply "
                "churn risk)"
            )
        if r["conversion_rate"] < 0.35 and r["surge_multiplier"] > 1.5:
            flags.append("high surge with low conversion — riders may be priced out")
        if r["fleet_utilization"] > 0.95 and r["conversion_rate"] < 0.6:
            flags.append("fleet near saturation with unmet demand — fleet shortage")

        if r["platform_margin"] <= 0:
            verdict = "DISCARD"
        elif flags:
            verdict = "ITERATE"
        else:
            verdict = "DEPLOY"
        flag_text = (" Issues: " + "; ".join(flags) + ".") if flags else ""
        lines.append(
            f"'{r['name']}': {verdict} (margin ${r['platform_margin']:,.0f}, "
            f"conversion {r['conversion_rate']:.1%}).{flag_text}"
        )
    lines.append(
        "[Local analysis — set ANTHROPIC_API_KEY for an AI-written narrative.]"
    )
    return " ".join(lines)


def generate_summary(results: List[Dict]) -> Dict:
    """
    Call Claude for a narrative summary. Returns {"summary": str, "source":
    "claude"|"fallback"}. Never raises.
    """
    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not api_key:
        return {"summary": fallback_summary(results), "source": "fallback"}

    try:
        import anthropic
        client = anthropic.Anthropic(api_key=api_key)
        message = client.messages.create(
            model=MODEL,
            max_tokens=500,
            messages=[{"role": "user", "content": build_prompt(results)}],
        )
        text = "".join(
            b.text for b in message.content if getattr(b, "type", None) == "text"
        ).strip()
        if text:
            return {"summary": text, "source": "claude"}
        return {"summary": fallback_summary(results), "source": "fallback"}
    except Exception as exc:  # noqa: BLE001 — degrade gracefully on any error
        return {
            "summary": (
                f"[AI summary unavailable: {type(exc).__name__}. Showing local "
                f"analysis.]\n\n" + fallback_summary(results)
            ),
            "source": "fallback",
        }
