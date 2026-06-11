# 📈 PriceSimLab — Tesla Robotaxi Pricing Simulator

> A dynamic-pricing simulation and scenario-planning engine for an autonomous ride network. Model revenue, platform margin, rider conversion, and fleet utilization — and quantify the **risk** of a price change — *before* it ships.

**Stack:** Next.js (React / TypeScript / Tailwind) frontend · Python (numpy + FastAPI) serverless engine · Anthropic Claude for plain-English narratives · deploys to **Vercel** as one project.

---

## Problem statement

Pricing in a two-sided autonomous network ripples in non-obvious ways: a surge that lifts short-term revenue can price out riders (conversion collapses), starve fleet owners (they pull cars → supply churn), or chase demand that the available fleet can't physically serve. Shipping a price change blind — straight to an experiment or production — is slow and expensive. **PriceSimLab simulates the full downstream effect first** — including an optimizer that finds the margin-maximizing price and a Monte Carlo engine that puts confidence bounds on the outcome — so the riskiest ideas are caught before any rider or vehicle ever sees them.

---

## What it does

| Capability | Detail |
|---|---|
| **Scenario comparison** | Configure up to 3 named pricing scenarios; see effective fare, trips, conversion, fleet utilization, revenue, owner payout, and Tesla margin side by side, best-per-metric highlighted. |
| **Dynamic surge engine** | Surge multiplier auto-selected from the live supply/demand balance (max when demand is high & fleet tight; min when demand is low or fleet abundant; interpolated between). |
| **Price optimizer** | `scipy`-free numerical solver scans the surge range and refines the peak to find the revenue- or margin-maximizing price — and reports the uplift over the rule-based auto-surge. |
| **Monte Carlo risk** | 5k–50k vectorized simulations with stochastic elasticity, demand, and energy cost → P10/P50/P90 margin bands, full distribution, and probability of negative margin. |
| **Data-calibrated elasticity** | Fits elasticity from 28 days of historical data via OLS on `ln(trips)`~`ln(fare)` (pooled + per-zone, with R²); one click applies it to matching scenarios. |
| **AI summary** | Claude reads the full numeric output and returns a PM-ready readout: best scenario, owner-health flags, deploy/iterate/discard calls, supply–demand imbalances. Degrades to a deterministic local summary if no API key. |
| **Baseline overlay & CSV export** | Toggle a historical reference across the table and charts; export the comparison as CSV. |

---

## The economic model (Tesla Robotaxi framing)

A two-sided autonomous ride network. Demand on one side; **fleet supply** on the other — Teslas made available to the network (Tesla-owned + owner-contributed, per the Tesla Network vision). A dynamic price (base **$/mile** × surge) moves demand via elasticity and meets available fleet capacity to produce completed trips.

```
surge          = f(demand_index, fleet_availability)        # supply/demand rationing
effective_fare = base_$/mile × surge × avg_trip_miles
demand         = requests × (1 + elasticity × %Δprice)      # constant-elasticity response
trips          = min(demand, fleet_capacity)                # two-sided constraint
gross_revenue  = effective_fare × trips
energy_cost    = trips × avg_trip_miles × energy_$/mile     # Tesla efficiency
owner_payout   = gross_revenue × owner_share                # incentivizes supply
tesla_margin   = gross_revenue − owner_payout − energy_cost − fixed_cost × trips
```

**The tension the tool surfaces:** price too low → margin collapses; too high → riders priced out (conversion craters); pay owners too little → supply churn. An owner-payout guardrail (65% of revenue) flags the third. See inline comments in [`api/_engine.py`](api/_engine.py) for the full derivation.

---

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Next.js on Vercel (React / Tailwind / Recharts)"]
        UI[Scenario configurator + 6 tabs]
    end
    subgraph Vercel["Vercel Python serverless function"]
        API["api/index.py — FastAPI (ASGI)"]
        ENG["_engine.py — numpy-only:\nsim · optimizer · Monte Carlo · calibration"]
        LLM["_llm.py — Claude (server-side key)"]
        DATA["_baseline.py — embedded history"]
    end
    CLAUDE[(Anthropic Claude API)]

    UI -- "fetch /api/*" --> API
    API --> ENG
    API --> LLM
    API --> DATA
    LLM -. on demand .-> CLAUDE
```

`vercel.json` rewrites every `/api/*` request to the single Python function; FastAPI routes internally. The engine is **numpy-only** (no pandas/scipy at runtime) so the serverless bundle stays well under Vercel's 250 MB limit and cold starts stay fast — a deliberate right-sizing choice.

---

## Screenshots

> _Add screenshots here after running locally._

- `[Comparison Tab]` — side-by-side scenarios, best-per-metric highlighted, owner-health warning, CSV export.
- `[Charts Tab]` — revenue/owner/margin bars, surge→conversion sensitivity curve, demand×fleet margin heatmap.
- `[Optimizer Tab]` — optimal surge vs auto-rule, uplift callout, objective-vs-surge curve with the optimum marked.
- `[Monte Carlo Tab]` — P10/P50/P90 cards, probability of negative margin, outcome histogram with break-even line.
- `[Calibration Tab]` — elasticity fitted from history (pooled + per-zone, R²).
- `[AI Summary Tab]` — Claude's plain-English readout.

---

## Run locally

The frontend and Python API share one origin in production. To replicate that locally, use the Vercel CLI (it runs Next.js **and** the Python function together):

```bash
# 1. Install toolchains
npm install
pip install -r requirements-dev.txt

# 2. (Optional) regenerate the synthetic baseline (writes data/baseline.csv + api/_baseline.py)
python data/generate_baseline.py

# 3. Run the full stack (Next.js + Python /api together)
npm i -g vercel
vercel dev
# → http://localhost:3000
```

> `next dev` alone serves the UI but **not** `/api/*` (those are Python serverless functions). Use `vercel dev` for the integrated app. You can also run the API standalone for testing: `uvicorn index:app --reload --app-dir api`.

### Environment variable: `ANTHROPIC_API_KEY`

The AI Summary calls Claude **server-side** (the key never reaches the browser). Without it, the summary endpoint returns a deterministic local analysis.

```bash
export ANTHROPIC_API_KEY="sk-ant-..."   # local
```

---

## Deploy to Vercel

1. Push this repo to GitHub and **Import** it in Vercel (it auto-detects Next.js; `requirements.txt` provisions the Python function).
2. Add `ANTHROPIC_API_KEY` under **Project → Settings → Environment Variables**.
3. Deploy. `vercel.json` wires `/api/*` → the Python function; no extra config needed.

---

## Tests & CI

```bash
pytest -q          # 28 tests: engine economics + FastAPI endpoints
npm run build      # type-check + production build
```

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the Python tests (and a baseline-determinism check) and the Next.js build on every push/PR.

---

## Project structure

```
pricesimlab/
├── api/
│   ├── index.py            # FastAPI app — the only Vercel serverless function
│   ├── _engine.py          # numpy-only: sim · optimizer · Monte Carlo · calibration
│   ├── _llm.py             # Claude integration (server-side key + fallback)
│   └── _baseline.py        # historical data embedded for the serverless runtime
├── app/                    # Next.js App Router (UI)
│   ├── page.tsx            # dashboard orchestrator
│   ├── layout.tsx · globals.css
│   ├── components/         # ScenarioForm, ComparisonTable, Charts, Optimizer,
│   │                       #   MonteCarlo, Calibration, AISummary
│   └── lib/                # api client · types · formatters
├── data/
│   ├── baseline.csv        # synthetic 7-day history (28 rows)
│   └── generate_baseline.py
├── tests/                  # pytest: engine + API
├── requirements.txt        # runtime (lean: fastapi + numpy + anthropic)
├── requirements-dev.txt    # tests/data-gen (adds pytest, httpx, pandas)
├── vercel.json · package.json · tailwind/next/ts configs
└── .github/workflows/ci.yml
```

---

## How it maps to real pricing-platform work

- **Pre-deployment simulation.** Mirrors the offline modeling pricing teams run before launching an experiment — sizing the expected revenue/margin impact so only promising ideas reach an A/B test.
- **Quantitative price optimization.** The solver finds the margin-maximizing price and quantifies what a static rule leaves on the table — the core "what price should we set?" question, answered with a number, not a vibe.
- **Decision-making under uncertainty.** Monte Carlo ships a *range* (P10/P50/P90) and an explicit probability of negative margin — how mature pricing/Finance orgs reason about downside, not point estimates.
- **Two-sided health & Finance partnership.** The owner-payout guardrail, energy-cost line, and margin decomposition encode the cross-functional reality that a price must balance rider conversion, fleet-owner earnings, and platform margin at once — the central tension a marketplace pricing org manages with Finance and Ops.
