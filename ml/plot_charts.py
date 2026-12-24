"""Render light-mode matplotlib deliverable charts.

Chart data comes from the Python holdout predictions and the exact TypeScript
optimizer, so no numbers are recomputed in a second language.
"""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib as mpl

mpl.use("Agg")

import matplotlib.pyplot as plt
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
HOLDOUT_PATH = ROOT / "ml" / "data" / "holdout_predictions.csv"
SENSITIVITY_PATH = ROOT / "ml" / "data" / "budget_sensitivity.json"
ASSETS_DIR = ROOT / "docs" / "assets"

CANVAS = "#F8FAFC"
SURFACE = "#FFFFFF"
TEXT = "#0F172A"
MUTED = "#475569"
GRID = "#E2E8F0"
ACCENT = "#2563EB"
POSITIVE = "#059669"
RISK = "#E11D48"
FOCUS_CORRIDOR = "C01"


def apply_style() -> None:
    mpl.rcParams.update({
        "figure.facecolor": CANVAS,
        "axes.facecolor": SURFACE,
        "axes.edgecolor": GRID,
        "axes.labelcolor": MUTED,
        "text.color": TEXT,
        "xtick.color": MUTED,
        "ytick.color": MUTED,
        "font.family": ["Segoe UI", "DejaVu Sans"],
        "font.size": 10,
        "axes.titlesize": 13,
        "axes.titleweight": "bold",
        "axes.grid": True,
        "grid.color": GRID,
        "grid.linewidth": 0.8,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "legend.frameon": False,
    })


def render_forecast_chart() -> None:
    if not HOLDOUT_PATH.exists():
        raise RuntimeError("Run ml/train_and_export.py before rendering charts")
    frame = pd.read_csv(HOLDOUT_PATH, parse_dates=["travel_week_start"])
    corridor = frame[frame["corridor_id"] == FOCUS_CORRIDOR].sort_values("travel_week_start")
    if corridor.empty:
        raise RuntimeError(f"Missing holdout rows for corridor {FOCUS_CORRIDOR}")

    mape = (corridor["booked_units"] - corridor["q50"]).abs() / corridor["booked_units"]
    mape = float(mape.mean() * 100)
    coverage = float(
        ((corridor["booked_units"] >= corridor["q10"]) & (corridor["booked_units"] <= corridor["q90"])).mean() * 100
    )
    name = str(corridor.iloc[-1]["corridor_name"])

    fig, axis = plt.subplots(figsize=(11.4, 4.9), dpi=180)
    fig.subplots_adjust(left=0.07, right=0.985, top=0.81, bottom=0.16)
    axis.fill_between(
        corridor["travel_week_start"],
        corridor["q10"],
        corridor["q90"],
        color=ACCENT,
        alpha=0.14,
        linewidth=0,
        label="P10–P90 forecast",
    )
    axis.plot(corridor["travel_week_start"], corridor["q50"], color=ACCENT, linewidth=2.0, label="Median forecast")
    axis.plot(
        corridor["travel_week_start"],
        corridor["booked_units"],
        color=TEXT,
        linewidth=1.4,
        alpha=0.75,
        label="Actual booked units",
    )
    fig.text(
        0.07,
        0.965,
        f"Demand forecast validation — {name}",
        color=TEXT,
        fontsize=13,
        fontweight="bold",
        ha="left",
        va="top",
    )
    fig.text(
        0.07,
        0.91,
        f"52-week holdout · corridor MAPE {mape:.1f}% · 80% interval coverage {coverage:.0f}%",
        color=MUTED,
        fontsize=9,
        ha="left",
        va="top",
    )
    axis.set_ylabel("Booked units")
    axis.set_xlabel("Travel week")
    axis.legend(loc="lower left", bbox_to_anchor=(0, 1.015), ncols=3)
    axis.margins(x=0.02)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    output = ASSETS_DIR / "forecast_validation.png"
    fig.savefig(output, facecolor=CANVAS, bbox_inches="tight")
    plt.close(fig)
    print(f"Wrote {output.relative_to(ROOT)}")


def render_sensitivity_chart() -> None:
    if not SENSITIVITY_PATH.exists():
        raise RuntimeError("Run npm run export:sensitivity before rendering the sensitivity chart")
    with SENSITIVITY_PATH.open("r", encoding="utf-8") as file:
        payload = json.load(file)
    frame = pd.DataFrame(payload["runs"])
    if frame.empty:
        raise RuntimeError("Sensitivity export contains no runs")

    budgets = frame["budgetInr"] / 100000.0
    markers = frame[frame["budgetInr"].isin([3000000, 5000000, 8000000])]
    marker_budgets = markers["budgetInr"] / 100000.0

    fig, (return_axis, risk_axis, capital_axis) = plt.subplots(
        3,
        1,
        figsize=(11.4, 7.8),
        dpi=180,
        sharex=True,
        gridspec_kw={"hspace": 0.52},
    )

    return_axis.plot(budgets, frame["expectedReturnPct"], color=ACCENT, linewidth=2.2)
    return_axis.scatter(marker_budgets, markers["expectedReturnPct"], color=ACCENT, s=34, zorder=3)
    for _, row in markers.iterrows():
        return_axis.annotate(
            f"{row['expectedReturnPct']:.1f}%",
            (row["budgetInr"] / 100000.0, row["expectedReturnPct"]),
            xytext=(0, 7),
            textcoords="offset points",
            ha="center",
            fontsize=9,
            color=TEXT,
        )
    return_axis.set_title("Expected return on deployed capital")
    return_axis.set_ylabel("Return (%)")

    cap = float(payload["cvarCapPct"])
    risk_axis.plot(budgets, frame["cvarPct"], color=RISK, linewidth=2.2)
    risk_axis.scatter(marker_budgets, markers["cvarPct"], color=RISK, s=34, zorder=3)
    risk_axis.axhline(cap, color=MUTED, linewidth=1.2, linestyle=(0, (4, 3)))
    risk_axis.text(
        float(budgets.iloc[0]),
        cap,
        f" Risk cap {cap:.1f}%",
        color=MUTED,
        va="bottom",
        fontsize=9,
    )
    for _, row in markers.iterrows():
        risk_axis.annotate(
            f"{row['cvarPct']:.1f}%",
            (row["budgetInr"] / 100000.0, row["cvarPct"]),
            xytext=(0, 7),
            textcoords="offset points",
            ha="center",
            fontsize=9,
            color=TEXT,
        )
    risk_axis.set_title("Realized portfolio 95% CVaR")
    risk_axis.set_ylabel("CVaR (% of budget)")

    capital_axis.plot(budgets, frame["deployedCapitalInr"] / 100000.0, color=POSITIVE, linewidth=2.2)
    capital_axis.scatter(
        marker_budgets,
        markers["deployedCapitalInr"] / 100000.0,
        color=POSITIVE,
        s=34,
        zorder=3,
    )
    for _, row in markers.iterrows():
        capital_axis.annotate(
            f"₹{row['deployedCapitalInr'] / 100000.0:.1f}L",
            (row["budgetInr"] / 100000.0, row["deployedCapitalInr"] / 100000.0),
            xytext=(0, 7),
            textcoords="offset points",
            ha="center",
            fontsize=9,
            color=TEXT,
        )
    capital_axis.set_title("Deployed capital (pre-buy spend + expected spot spend)")
    capital_axis.set_ylabel("Deployed capital (₹ lakh)")
    capital_axis.set_xlabel("Maximum input budget (₹ lakh)")
    capital_axis.set_xticks([20, 30, 40, 50, 60, 70, 80, 90, 100])
    capital_axis.set_xticklabels(["20", "30", "40", "50", "60", "70", "80", "90", "100"])

    fig.suptitle("Budget sensitivity from the deterministic optimizer", y=0.985, fontsize=13, color=TEXT)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    output = ASSETS_DIR / "budget_sensitivity.png"
    fig.savefig(output, facecolor=CANVAS, bbox_inches="tight")
    plt.close(fig)
    print(f"Wrote {output.relative_to(ROOT)}")


def main() -> None:
    apply_style()
    render_forecast_chart()
    render_sensitivity_chart()


if __name__ == "__main__":
    main()
