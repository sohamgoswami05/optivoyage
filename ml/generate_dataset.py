"""Generate the deterministic synthetic TBO corridor-week dataset.

The historical file contains 8 corridors x 364 weekly observations. Every
predictor is observable at the corridor's procurement decision date, 8 weeks
before the travel week. Realized outcomes are kept in separate columns and are
never used as model inputs.

The planning file contains one future travel week per corridor, with the same
predictor schema and no outcome columns.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

DATA_DIR = Path(__file__).resolve().parent / "data"
HISTORICAL_PATH = DATA_DIR / "historical_corridors.csv"
PLANNING_PATH = DATA_DIR / "planning_features.csv"

SEED = 20260201
START_WEEK = pd.Timestamp("2020-01-06")
WEEK_COUNT = 364
TRAILING_WEEKS = 4
DECISION_LEAD_WEEKS = 8
PLANNING_TRAVEL_WEEK = pd.Timestamp("2027-02-01")
PLANNING_DECISION_WEEK = pd.Timestamp("2026-12-21")


@dataclass(frozen=True)
class CorridorSpec:
    corridor_id: str
    name: str
    inventory_type: str
    origin: str | None
    destination: str
    unit_label: str
    capacity_units: int
    base_demand: float
    base_l2b: float
    base_cancel: float
    base_sell: float
    wholesale_ratio: float
    spot_ratio: float
    base_lead_time: float
    supplier_mode: str
    supplier_latency: float
    base_fill_rate: float
    peaks: tuple[tuple[float, float, float], ...]
    events: tuple[tuple[float, str, str, float], ...]


CORRIDORS: tuple[CorridorSpec, ...] = (
    CorridorSpec(
        "C01", "Goa Beach Hotels", "hotel", None, "Goa", "room-nights",
        442, 323, 7.8, 0.072, 3870, 0.78, 0.94, 18.0, "API", 1.4, 0.94,
        ((1, 0.45, 3), (52, 0.38, 2), (27, -0.35, 4)),
        ((52, "New Year", "festival", 0.88), (51, "Sunburn Festival", "festival", 0.82), (5, "Goa Carnival", "festival", 0.78)),
    ),
    CorridorSpec(
        "C02", "Jaipur Heritage Hotels", "hotel", None, "Jaipur", "room-nights",
        357, 238, 9.4, 0.065, 3350, 0.79, 0.92, 21.0, "API", 1.8, 0.91,
        ((45, 0.38, 5), (8, 0.25, 3), (30, -0.20, 4)),
        ((3, "Jaipur Literature Festival", "conference", 0.74), (46, "Wedding Season", "festival", 0.66)),
    ),
    CorridorSpec(
        "C03", "Kerala Backwater Resorts", "hotel", None, "Alleppey", "room-nights",
        374, 255, 10.6, 0.058, 3525, 0.80, 0.91, 24.0, "EDI", 3.6, 0.88,
        ((48, 0.35, 4), (8, 0.25, 3), (30, -0.15, 4)),
        ((36, "Nehru Trophy Boat Race", "sport", 0.71), (52, "New Year", "festival", 0.69)),
    ),
    CorridorSpec(
        "C04", "Shimla Hill Hotels", "hotel", None, "Shimla", "room-nights",
        323, 196, 8.1, 0.062, 3100, 0.81, 0.94, 16.0, "EDI", 4.2, 0.86,
        ((21, 0.45, 4), (52, 0.35, 3), (33, -0.25, 4)),
        ((23, "Summer Festival", "festival", 0.64), (1, "New Year", "festival", 0.60)),
    ),
    CorridorSpec(
        "C05", "Dubai City Hotel Block", "hotel", None, "Dubai", "room-nights",
        306, 162, 12.4, 0.083, 6200, 0.82, 0.94, 28.0, "API", 1.1, 0.96,
        ((51, 0.50, 5), (7, 0.40, 4), (30, -0.40, 5)),
        ((2, "Dubai Shopping Festival", "festival", 0.90), (45, "GITC Conference", "conference", 0.73), (5, "Dubai Desert Classic", "sport", 0.80)),
    ),
    CorridorSpec(
        "C06", "Singapore City Hotel Block", "hotel", None, "Singapore", "room-nights",
        289, 153, 11.8, 0.078, 6360, 0.83, 0.93, 27.0, "API", 1.2, 0.95,
        ((31, 0.35, 4), (52, 0.22, 3), (18, -0.10, 4)),
        ((38, "Formula 1 Grand Prix", "sport", 0.86), (48, "Year-End Events", "festival", 0.68)),
    ),
    CorridorSpec(
        "C07", "Delhi–Goa Flight Block", "flight_block", "Delhi", "Goa", "seats",
        374, 255, 8.9, 0.091, 5330, 0.84, 0.94, 14.0, "API", 0.8, 0.93,
        ((1, 0.55, 3), (22, 0.30, 3), (30, -0.20, 3)),
        ((1, "New Year Departures", "festival", 0.83), (23, "Summer Getaway", "holiday", 0.61), (5, "Republic Day Getaway", "holiday", 0.74)),
    ),
    CorridorSpec(
        "C08", "Mumbai–Dubai Flight Block", "flight_block", "Mumbai", "Dubai", "seats",
        306, 179, 10.2, 0.097, 5850, 0.84, 0.92, 15.0, "EDI", 2.1, 0.90,
        ((50, 0.45, 4), (8, 0.25, 3), (28, -0.25, 4)),
        ((45, "Business Travel Peak", "conference", 0.77), (9, "Winter Escapes", "holiday", 0.69)),
    ),
)
HOLIDAY_WEEKS = {1, 45, 52, 53}
SCHOOL_WEEKS = {1, 15, 16, 17, 18, 21, 42, 43, 44, 45, 52, 53}


def cyclic_distance(a: float, b: float, period: float = 52.0) -> float:
    delta = abs(a - b) % period
    return min(delta, period - delta)


def seasonal_multiplier(week: float, peaks: tuple[tuple[float, float, float], ...]) -> float:
    multiplier = 1.0
    for peak_week, amplitude, width in peaks:
        if width <= 0:
            continue
        distance = cyclic_distance(week, peak_week)
        multiplier += amplitude * np.exp(-0.5 * (distance / width) ** 2)
    return float(max(0.55, multiplier))


def event_for_week(week: float, events: tuple[tuple[float, str, str, float], ...]):
    for event_week, label, event_type, base_intensity in events:
        if cyclic_distance(week, event_week) <= 1.0:
            return label, event_type, base_intensity
    return None, "none", 0.0


def season_name(multiplier: float) -> str:
    if multiplier >= 1.18:
        return "peak"
    if multiplier <= 0.90:
        return "off"
    return "shoulder"


def soldout_from_pressure(bookings: float, capacity: int, rng: np.random.Generator) -> float:
    ratio = bookings / max(capacity, 1)
    base = max(0.0, (ratio - 0.72) / 0.28)
    noisy = base * rng.uniform(0.80, 1.20)
    return float(np.clip(noisy, 0.0, 0.98))


def corridor_history(spec: CorridorSpec, rng: np.random.Generator) -> pd.DataFrame:
    travel_weeks = pd.date_range(START_WEEK, periods=WEEK_COUNT, freq="7D")
    rows: list[dict[str, object]] = []
    soldout_rates: list[float] = []
    lead_times: list[float] = []
    cancel_rates: list[float] = []
    bookings_cache: list[float] = []

    for week_index, travel_week in enumerate(travel_weeks):
        iso_week = int(travel_week.isocalendar().week)
        season = seasonal_multiplier(iso_week, spec.peaks)
        event_label, event_type, base_intensity = event_for_week(iso_week, spec.events)
        event_intensity = float(base_intensity * rng.uniform(0.80, 1.20)) if event_label else 0.0
        event_flag = bool(event_label is not None and event_intensity > 0)
        event_lift = 1.0 + event_intensity * 0.24 if event_flag else 1.0
        conversion_pressure = rng.uniform(0.92, 1.08)
        expected = spec.base_demand * season * event_lift * conversion_pressure
        expected = max(15.0, expected)

        look_to_book = spec.base_l2b * rng.uniform(0.88, 1.12)
        if event_flag:
            look_to_book *= rng.uniform(0.90, 1.08)
        search_volume = int(round(expected * look_to_book))
        booked_units = int(round(min(spec.capacity_units, expected * rng.lognormal(0.0, 0.13))))
        booked_units = max(8, booked_units)

        cancellation_rate = float(np.clip(spec.base_cancel * rng.lognormal(0.0, 0.22), 0.01, 0.24))
        net_booked_units = int(round(booked_units * (1.0 - cancellation_rate)))

        soldout_rate = soldout_from_pressure(booked_units, spec.capacity_units, rng)
        lead_time = float(np.clip(
            spec.base_lead_time * (1.0 + 0.35 * (season - 1.0))
            + (3.0 if event_flag else 0.0)
            + rng.normal(0.0, 1.8),
            4.0, 55.0,
        ))

        competitor_price_index = float(np.clip(rng.lognormal(0.0, 0.035), 0.88, 1.14))
        reference_sell_price = int(round(spec.base_sell * competitor_price_index))
        wholesale_cost = int(round(reference_sell_price * spec.wholesale_ratio))
        spot_cost = int(round(reference_sell_price * spec.spot_ratio))
        supplier_latency = float(np.clip(
            spec.supplier_latency * (1.0 + 0.20 * (season - 1.0))
            + rng.uniform(0.0, 0.35),
            0.2, 12.0,
        ))
        spot_fill_rate = float(np.clip(spec.base_fill_rate * rng.uniform(0.95, 1.03), 0.70, 0.99))

        decision_week = travel_week - pd.Timedelta(weeks=DECISION_LEAD_WEEKS)
        if week_index >= DECISION_LEAD_WEEKS + TRAILING_WEEKS:
            trailing_soldout = float(np.mean(soldout_rates[week_index - 12:week_index - 8]))
            trailing_cancel = float(np.mean(cancel_rates[week_index - 12:week_index - 8]))
            trailing_lead = float(np.mean(lead_times[week_index - 12:week_index - 8]))
        else:
            trailing_soldout = 0.08
            trailing_cancel = spec.base_cancel
            trailing_lead = spec.base_lead_time

        if week_index >= 52:
            bookings_ly = bookings_cache[week_index - 52]
        else:
            bookings_ly = spec.base_demand * season

        rows.append({
            "corridor_id": spec.corridor_id,
            "corridor_name": spec.name,
            "inventory_type": spec.inventory_type,
            "origin": spec.origin,
            "destination": spec.destination,
            "unit_label": spec.unit_label,
            "travel_week_start": travel_week.strftime("%Y-%m-%d"),
            "decision_week_start": decision_week.strftime("%Y-%m-%d"),
            "lead_weeks": DECISION_LEAD_WEEKS,
            "iso_week": iso_week,
            "season": season_name(season),
            "capacity_units": spec.capacity_units,
            "search_volume": search_volume,
            "look_to_book": round(look_to_book, 2),
            "soldout_rate_trailing_4w": round(trailing_soldout, 4),
            "cancel_rate_trailing_4w": round(trailing_cancel, 4),
            "bookings_ly": int(round(bookings_ly)),
            "avg_lead_time_days": round(trailing_lead, 1),
            "holiday_flag": iso_week in HOLIDAY_WEEKS,
            "school_holiday_flag": iso_week in SCHOOL_WEEKS,
            "event_flag": event_flag,
            "event_type": event_type,
            "event_label": event_label or "none",
            "event_intensity": round(event_intensity, 3),
            "competitor_price_index": round(competitor_price_index, 3),
            "wholesale_cost_inr": wholesale_cost,
            "spot_cost_inr": spot_cost,
            "reference_sell_price_inr": reference_sell_price,
            "supplier_api_latency_hours": round(supplier_latency, 2),
            "supplier_mode": spec.supplier_mode,
            "spot_fill_rate": round(spot_fill_rate, 3),
            "booked_units": booked_units,
            "cancellation_rate": round(cancellation_rate, 4),
            "net_booked_units": net_booked_units,
        })
        soldout_rates.append(soldout_rate)
        cancel_rates.append(cancellation_rate)
        lead_times.append(lead_time)
        bookings_cache.append(booked_units)

    return pd.DataFrame(rows)


def planning_features(history: pd.DataFrame, specs: tuple[CorridorSpec, ...], rng: np.random.Generator) -> pd.DataFrame:
    rows: list[dict[str, object]] = []
    iso_week = int(PLANNING_TRAVEL_WEEK.isocalendar().week)
    history_by_id = {spec.corridor_id: history[history["corridor_id"] == spec.corridor_id] for spec in specs}

    for spec in specs:
        corridor_history = history_by_id[spec.corridor_id]
        season = seasonal_multiplier(iso_week, spec.peaks)
        event_label, event_type, base_intensity = event_for_week(iso_week, spec.events)
        event_intensity = (
            float(np.clip(base_intensity * rng.uniform(0.95, 1.08), 0.68, 0.85))
            if event_label
            else 0.0
        )
        event_flag = bool(event_label is not None and event_intensity > 0)

        decision_rows = corridor_history[
            corridor_history["travel_week_start"] >= (PLANNING_DECISION_WEEK - pd.Timedelta(weeks=4)).strftime("%Y-%m-%d")
        ].sort_values("travel_week_start")
        decision_rows = decision_rows[decision_rows["travel_week_start"] < PLANNING_DECISION_WEEK.strftime("%Y-%m-%d")]
        if len(decision_rows) < TRAILING_WEEKS:
            raise RuntimeError("Insufficient history for planning trailing signals")
        recent = decision_rows.tail(TRAILING_WEEKS)

        same_week_last_year = corridor_history[
            corridor_history["travel_week_start"] == (PLANNING_TRAVEL_WEEK - pd.Timedelta(weeks=52)).strftime("%Y-%m-%d")
        ]
        if same_week_last_year.empty:
            bookings_ly = int(round(spec.base_demand * season))
        else:
            bookings_ly = int(same_week_last_year.iloc[-1]["booked_units"])

        competitor_price_index = float(np.clip(rng.lognormal(0.0, 0.035), 0.88, 1.14))
        reference_sell_price = int(round(spec.base_sell * competitor_price_index))
        wholesale_cost = int(round(reference_sell_price * spec.wholesale_ratio))
        spot_cost = int(round(reference_sell_price * spec.spot_ratio))
        supplier_latency = float(np.clip(
            spec.supplier_latency * (1.0 + 0.20 * (season - 1.0))
            + (0.5 if event_flag else 0.0)
            + rng.uniform(0.0, 0.25),
            0.2, 12.0,
        ))
        spot_fill_rate = float(np.clip(spec.base_fill_rate * rng.uniform(0.95, 1.03), 0.70, 0.99))

        rows.append({
            "corridor_id": spec.corridor_id,
            "corridor_name": spec.name,
            "inventory_type": spec.inventory_type,
            "origin": spec.origin,
            "destination": spec.destination,
            "unit_label": spec.unit_label,
            "travel_week_start": PLANNING_TRAVEL_WEEK.strftime("%Y-%m-%d"),
            "decision_week_start": PLANNING_DECISION_WEEK.strftime("%Y-%m-%d"),
            "lead_weeks": int((PLANNING_TRAVEL_WEEK - PLANNING_DECISION_WEEK).days // 7),
            "iso_week": iso_week,
            "season": season_name(season),
            "capacity_units": spec.capacity_units,
            "search_volume": int(round(recent.iloc[-1]["search_volume"] * rng.uniform(0.98, 1.05))),
            "look_to_book": round(float(recent.iloc[-1]["look_to_book"]) * rng.uniform(0.98, 1.02), 2),
            "soldout_rate_trailing_4w": round(float(recent["soldout_rate_trailing_4w"].iloc[-1]), 4),
            "cancel_rate_trailing_4w": round(float(recent["cancel_rate_trailing_4w"].iloc[-1]), 4),
            "bookings_ly": bookings_ly,
            "avg_lead_time_days": round(float(recent["avg_lead_time_days"].iloc[-1]), 1),
            "holiday_flag": iso_week in HOLIDAY_WEEKS,
            "school_holiday_flag": iso_week in SCHOOL_WEEKS,
            "event_flag": event_flag,
            "event_type": event_type,
            "event_label": event_label or "none",
            "event_intensity": round(event_intensity, 3),
            "competitor_price_index": round(competitor_price_index, 3),
            "wholesale_cost_inr": wholesale_cost,
            "spot_cost_inr": spot_cost,
            "reference_sell_price_inr": reference_sell_price,
            "supplier_api_latency_hours": round(supplier_latency, 2),
            "supplier_mode": spec.supplier_mode,
            "spot_fill_rate": round(spot_fill_rate, 3),
        })
    return pd.DataFrame(rows)


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(SEED)
    frames = [corridor_history(spec, rng) for spec in CORRIDORS]
    history = pd.concat(frames, ignore_index=True)
    history = history.sort_values(["travel_week_start", "corridor_id"], kind="mergesort").reset_index(drop=True)

    planning = planning_features(history, CORRIDORS, rng)

    history.to_csv(HISTORICAL_PATH, index=False, float_format="%.4f")
    planning.to_csv(PLANNING_PATH, index=False, float_format="%.4f")

    print(f"Wrote {len(history)} historical rows to {HISTORICAL_PATH}")
    print(f"Wrote {len(planning)} planning rows to {PLANNING_PATH}")
    print(history.groupby("corridor_id")["booked_units"].agg(["mean", "min", "max"]).round(1))


if __name__ == "__main__":
    main()
