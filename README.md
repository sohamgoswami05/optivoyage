# OptiVoyage AI

Budget-capped travel inventory pre-buy, dynamic pricing, and tail-risk workstation for **TBO.com — VOYAGEHACK 4.0 (Track 1: Automate Inventory Optimization)**.

[![Live Demo](https://img.shields.io/badge/Live_Demo-optivoyage.pages.dev-1D4ED8?style=flat-square)](https://optivoyage.pages.dev)
[![Repository](https://img.shields.io/badge/GitHub-sohamgoswami05%2Foptivoyage-0F172A?style=flat-square)](https://github.com/sohamgoswami05/optivoyage)
[![Deterministic Check](https://img.shields.io/badge/verify%3Apreset-Golden%20match-047857?style=flat-square)](#quick-start--deterministic-replay)

- **Live:** https://optivoyage.pages.dev *(HTTP 200 verified)*
- **Upcoming Version Demo:** https://optivoyageai.pages.dev
- **Team:** Chup-Chaps
- **Team Member(s):** Soham Goswami (Team Leader), Saswatayu Sengupta (Team Member)
- **Track:** Track 1 — Automate Inventory Optimization

![OptiVoyage AI single-screen workstation showing the default ₹50,00,000 preset](docs/assets/dashboard_hero.png)

---

## Problem Statement Coverage Matrix

OptiVoyage AI maps directly to the five official Track 1 objectives. All numerical outputs shown below and in the UI are **modeled prototype outputs on a synthetic B2B dataset** (`2,912` weekly rows, seed `20260201`), not official TBO targets or live production uplift.

| Official Objective | What the System Does | Code Module | Workstation UI Proof |
| :--- | :--- | :--- | :--- |
| **1. Predict Demand** | Trains quantile `GradientBoostingRegressor` models (`P10 / P50 / P90`) on `44` features spanning prior-year bookings, search volume, look-to-book (L2B), seasonality, sold-out rates, and event signals (`52`-week holdout `MAPE 10.50%`, `R² 0.826`). | `ml/train_and_export.py` → `src/data/ml_artifacts.json` | Demand vs Allocation chart (`P10–P50–P90` band), Method modal holdout table, footer provenance |
| **2. Identify Opportunities** | Classifies corridors into `Event Surge` (`event_intensity >= 0.6`: `C01`, `C05`, `C07`) vs. `Core`, computes wholesale-vs-spot procurement discounts, and recommends pre-buy lead dates. | `src/engine/pricingWaterfall.ts`, `src/ui/CorridorTable.tsx` | `Event Surge` filter & amber tags, `Whs −X%` procurement discount, `Order <date> / <N>d lead` column |
| **3. Optimize Investments** | Allocates a user-supplied maximum budget under an `80/20` pre-buy / spot-reserve cap using deterministic marginal expected profit per rupee invested across `8` hotel and flight-block corridors. | `src/engine/optimizer.ts` (`solve`) | Live `₹10L–₹1Cr` budget slider, `₹30L` / `₹50L Default` / `₹80L` presets, unified 6-metric KPI strip |
| **4. Maximize Profitability** | Evaluates a `-12%` to `+15%` (`3%` step) constant-elasticity pricing grid jointly with pre-buy quantities and spot capacity, maximizing expected net profit net of cancellations and unsold inventory. | `src/engine/pricingWaterfall.ts` | Price Elasticity & Profit Curve chart, interior vs. `+15.0% cap` delta indicators, CSV export |
| **5. Manage Risk** | Runs a seeded `5,000`-path correlated Monte Carlo simulation (common shock weight `0.50`, demand σ floor `0.42`, correlated cancellations), enforces a `5.8%` 95% tail CVaR ceiling, and models a 4-stage liquidation waterfall (`34.2%` effective recovery). | `src/engine/riskCvar.ts`, `src/engine/pricingWaterfall.ts` | Portfolio P&L & CVaR histogram (`-5.8%` cap line), KPI Card 6 status (`Within Cap` / `Cap Active · Binding`), 4-Stage Liquidation bar |

**Additional Brief Coverage (Pre-Buy, Supplier Integration & Pricing):**
- **Supplier Modes:** Models `API` and `EDI` supplier feeds per corridor with explicit `contractLeadTimeDays`, `spotLeadTimeDays`, `apiLatencyHours`, and `spotFillRatePct` fields surfaced in the table and inspector signal micro-strip.
- **Pre-Buy Timing & Procurement Edge:** Each corridor calculates a deterministic order window (`contractLeadTimeDays + round(eventIntensity × 10) + round(allocationShare × 7)`) and displays its wholesale discount relative to spot (`Whs −X%`).
- **Pricing Guardrails:** Separates interior optimal prices (`0.0%` to `+12.0%` in cobalt) from boundary-capped quotes (`+15.0% cap` in amber) so commercial reviewers can audit where elasticity stops versus where the ceiling binds.

---

## Verified Modeled Benchmarks (`₹30L`, `₹50L Default`, `₹80L`)

> All figures below are **deterministic modeled outputs on the synthetic benchmark dataset** (`2,912` weekly rows, `5,000` Monte Carlo paths, seed `20260201`, horizon `Feb 1–7, 2027`). Changing the budget slider recalculates every number live in the browser (`< 30 ms` p95).

| Metric | `₹30,00,000` | `₹50,00,000` *(Default)* | `₹80,00,000` |
| :--- | ---: | ---: | ---: |
| **Pre-Buy Spend** (`80%` cap) | `₹23,99,932` | `₹39,98,960` | `₹46,89,259` |
| **Unallocated Pre-Buy** | `₹68` | `₹1,040` | `₹17,10,741` |
| **Expected Spot Spend** (`20%` reserve) | `₹4,51,439` | `₹5,31,677` | `₹8,55,763` |
| **Deployed Capital** (`Pre-Buy + Exp. Spot`) | `₹28,51,371` | `₹45,30,637` | `₹55,45,022` |
| **Expected Net Profit** | `₹10,52,339` | `₹12,99,987` | `₹13,31,531` |
| **Expected Return** (`Net Profit ÷ Deployed`) | `+36.9%` | `+28.7%` | `+24.0%` |
| **Bookable Availability** (`5,000`-path MC) | `60.1%` | `77.5%` | `78.3%` |
| **95% Tail CVaR** (`cap 5.8%`) | `0.0%` (`₹0`) | `1.6%` (`₹80,732`) | `1.5%` (`₹1,16,917`) |
| **Interior Price Deltas** (strictly `< +15.0%`) | `0 / 8` | `4 / 8` | `6 / 8` |
| **Units Allocated** (`Pre-Buy / Spot Cap`) | `641 / 121` | `1,098 / 204` | `1,315 / 330` |

At the default **`₹50,00,000`** preset: `3` corridors trigger **Event Surge** (`C01` Goa Carnival, `C05` Dubai Desert Classic, `C07` Republic Day Getaway), and `C01` recommends **Order Jan 2 (`30d` lead)**. At **`₹80,00,000`**, the `80/20` rule acts as a ceiling rather than a spending floor, surfacing `₹17,10,741` of unallocated capital once marginal return and capacity bind.

| Forecast Validation (52-Week Holdout) | Budget Sensitivity (`₹30L` – `₹80L`) |
| :---: | :---: |
| ![52-week holdout forecast validation chart](docs/assets/forecast_validation.png) | ![Budget sensitivity chart across INR presets](docs/assets/budget_sensitivity.png) |

---

## Key Workstation Capabilities

- **Live Budget Controls (`ControlBar.tsx`):** `₹10,00,000` to `₹1,00,00,000` slider (`₹1,00,000` step), gliding `₹30L` / `₹50L Default` / `₹80L` segmented presets (`prefers-reduced-motion` safe), `Reset`, and live solve-latency readout (`< 30 ms` p95).
- **Corridor Filter & Sort (`CorridorTable.tsx`):** Single-row segmented filters (`All`, `Hotels`, `Flights`, `Event Surge`), 3-state numeric/date sorting (`PRE-BUY QTY`, `REC. PRICE`, `NET PROFIT / RET.`, `AVAIL.`, `BUY WINDOW`), native keyboard row selection (`Enter` / `Space`), and `(filtered)` badge when the inspected corridor is hidden by a filter.
- **Procurement Edge (`CorridorTable.tsx`):** Inline `Whs −X%` badge showing each corridor's wholesale pre-buy discount below the spot rate.
- **Inspector Signal Micro-Strip (`InspectorPanel.tsx`):** Single-line summary of supplier mode, wholesale vs. spot INR costs, price elasticity, cancellation volatility (`σ`), and contract lead days.
- **4 Custom SVG Diagnostics (`InspectorCharts.tsx`):** Demand vs Allocation (`P10–P50–P90`), Price Elasticity & Profit Curve (consistent axis scale), Portfolio P&L & CVaR Histogram (`-5.8%` dashed crimson line), and 4-Stage Liquidation Waterfall bar (`34.2%` effective recovery).
- **`Method` Audit Modal (`MethodModal.tsx`):** Single-tab, 2-column reference dialog exposing dataset splits, top GBDT features, holdout metrics, Monte Carlo seed/shock constants, guardrails, and liquidation stages directly from `ml_artifacts.json`.
- **CSV Export & Static Security:** Quoted numeric CSV export (`optivoyage_plan_<budget>.csv`) with confirmation feedback, self-hosted `Inter Variable` font, zero backend calls, and Cloudflare Pages CSP headers (`public/_headers`, `script-src 'self'`, `font-src 'self' data:`).

---

## Quick Start & Deterministic Replay

```bash
git clone https://github.com/sohamgoswami05/optivoyage.git
cd optivoyage
npm install
npm run dev
```

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite dev server locally |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run verify:preset` | Verify determinism, invariants, `scripts/preset_golden.json` match, and p50/p95 latency |
| `npm run export:sensitivity` | Export budget-sensitivity dataset for chart generation |
| `npm run build` | Typecheck and build static production bundle into `dist/` |
| `npm run preview -- --port 4173 --strictPort` | Serve the production `dist/` bundle locally |

> **To reproduce the default preset exactly:** run `npm run verify:preset` — it compares live solver output byte-identically against `scripts/preset_golden.json` and reports p50/p95 latency (`< 30 ms` target).

Optional offline ML artifact regeneration (Python 3):

```bash
pip install -r ml/requirements.txt
python ml/generate_dataset.py
python ml/train_and_export.py
python ml/plot_charts.py
```

---

## Project Structure

```text
optivoyage/
├── ml/                        # Python synthetic data, quantile GBDT training, chart export
│   ├── generate_dataset.py
│   ├── train_and_export.py
│   ├── plot_charts.py
│   └── requirements.txt
├── src/
│   ├── data/ml_artifacts.json # Exported model forecasts, holdout metrics, risk & waterfall schema
│   ├── engine/                # Deterministic browser optimizer & risk engine
│   │   ├── optimizer.ts       # Fixed-point marginal allocation + CVaR bisection (solve)
│   │   ├── pricingWaterfall.ts# Elasticity grid, buy-window timing, 4-stage liquidation
│   │   ├── riskCvar.ts        # Seeded 5,000-path correlated Monte Carlo & CVaR
│   │   ├── format.ts          # Locale-stable Indian lakh INR formatting
│   │   └── types.ts
│   ├── ui/                    # React 19 + Tailwind CSS v4 workstation components
│   │   ├── ControlBar.tsx
│   │   ├── KpiStrip.tsx
│   │   ├── CorridorTable.tsx
│   │   ├── InspectorPanel.tsx
│   │   ├── InspectorCharts.tsx
│   │   ├── MethodModal.tsx
│   │   └── analytics.ts       # UI helpers (price curve, histogram bins, CSV export)
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── scripts/
│   ├── verify_preset.ts       # Byte-identical golden snapshot & latency verifier
│   ├── export_sensitivity.ts
│   └── preset_golden.json
├── public/                    # Static shipping assets (favicon.svg, og-preview.png, _headers)
├── docs/
│   ├── ARCHITECTURE.md        # Technical blueprint, formulas & TBO integration path
│   └── assets/                # dashboard_hero.png, forecast_validation.png, budget_sensitivity.png
├── vite.config.ts             # base: "/" for Cloudflare Pages root deploy
└── index.html
```

---

## Assumptions, Synthetic Disclosure & Production Roadmap

- **Synthetic Data Disclosure:** All `2,912` weekly demand rows, look-to-book ratios, sold-out histories, supplier lead times, and wholesale/spot prices are synthetically generated (seed `20260201`). No proprietary TBO booking data or live supplier credentials are stored in this repository.
- **Modeled vs. Projected Impact:** Benchmark metrics (`+28.7%` return, `77.5%` availability, `1.6%` CVaR at `₹50L`) are **modeled prototype outputs**, not measured live production uplift.
- **80/20 Cap Semantics:** The `80%` pre-buy / `20%` spot reserve split is an upper policy ceiling, not a spending floor. Unallocated capital is intentionally surfaced when capacity, marginal return, or CVaR binds.
- **Availability vs. Coverage:** Bookable Availability (`77.5%`) measures `5,000`-path Monte Carlo demand fulfillment; it is distinct from the ML model's `80%` holdout prediction interval coverage (`76.2%`).
- **Production Roadmap (Projected):**
  1. Replace `ml_artifacts.json` with scheduled ingestion from TBO's live booking, L2B, cancellation, and supplier contract warehouse.
  2. Add rolling `T-90 / T-35 / T-10` re-optimization runs as bookings materialize.
  3. Incorporate supplier SLA reliability scoring and live `API` / `EDI` allotment availability checks.
  4. Support configurable risk-appetite profiles (conservative / balanced / growth CVaR ceilings) and ERP/PO dispatch.

---

## AI Coding Assistants Used & Round 2 Deliverables

**AI Coding Assistants Disclosure:**
- **Claude Code:** Architecture scaffolding, deterministic engine design, and code review.
- **Gemini:** Design critique, formula reconciliation, and documentation alignment.
- **Antigravity IDE:** Frontend UI build, micro-interactions, static security audit, and verification runs.

**Round 2 Deliverables:**
- **Live App (Cloudflare Pages):** https://optivoyage.pages.dev
- **GitHub Repository:** https://github.com/sohamgoswami05/optivoyage
- **Architecture Blueprint:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **10-Slide Presentation Deck:** `[PENDING: 10-slide deck link]`
- **Explainer Video (3.5–4 min):** `[PENDING: Explainer video URL]`
