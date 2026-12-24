"""Train quantile demand models and export the browser artifact.

The model target is gross booked units for a corridor's travel week. All
features are observable at the procurement decision date. The final 52 weeks
are a true holdout and are never used for training or feature selection.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "ml" / "data"
HISTORICAL_PATH = DATA_DIR / "historical_corridors.csv"
PLANNING_PATH = DATA_DIR / "planning_features.csv"
HOLDOUT_PATH = DATA_DIR / "holdout_predictions.csv"
ARTIFACT_PATH = ROOT / "src" / "data" / "ml_artifacts.json"

SEED = 42
QUANTILES = (0.10, 0.50, 0.90)
TEST_WEEKS = 52
CORRIDOR_ORDER = [f"C{index:02d}" for index in range(1, 9)]

# Constant corridor elasticities paired with the wholesale ratios in
# ml/generate_dataset.py so that the unconstrained monopoly optimum
#   wholesale_ratio * |e| / (|e| - 1)
# spans ~0.96-1.10 of the reference selling price across the 8 corridors.
PRICE_ELASTICITY = {
    "C01": -5.20,
    "C02": -5.05,
    "C03": -4.90,
    "C04": -4.75,
    "C05": -4.60,
    "C06": -4.45,
    "C07": -4.30,
    "C08": -4.20,
}

CONTRACT_LEAD_DAYS = {
    "C01": 18,
    "C02": 21,
    "C03": 24,
    "C04": 16,
    "C05": 28,
    "C06": 27,
    "C07": 14,
    "C08": 15,
}

SPOT_LEAD_DAYS = {
    "C01": 3,
    "C02": 5,
    "C03": 6,
    "C04": 6,
    "C05": 3,
    "C06": 3,
    "C07": 2,
    "C08": 4,
}

NUMERIC_FEATURES = [
    "capacity_units",
    "search_volume",
    "look_to_book",
    "soldout_rate_trailing_4w",
    "cancel_rate_trailing_4w",
    "bookings_ly",
    "avg_lead_time_days",
    "holiday_flag",
    "school_holiday_flag",
    "event_intensity",
    "competitor_price_index",
    "wholesale_cost_inr",
    "spot_cost_inr",
    "reference_sell_price_inr",
    "supplier_api_latency_hours",
    "spot_fill_rate",
    "lead_weeks",
    "iso_week",
    "week_sin1",
    "week_cos1",
    "week_sin2",
    "week_cos2",
    "log_search_volume",
    "log_look_to_book",
]

CATEGORICAL_FEATURES = [
    "corridor_id",
    "inventory_type",
    "season",
    "event_type",
    "supplier_mode",
]

# 4-stage liquidation waterfall. Effective recovery of wholesale cost
# (sum of stage weights x realizations) is ~0.342.
WATERFALL = [
    {"stage": 1, "name": "Agent markdown", "triggerDaysBeforeTravel": 14, "takeRateOfRemaining": 0.35, "realizationPctOfCost": 0.52},
    {"stage": 2, "name": "OTA flash sale", "triggerDaysBeforeTravel": 7, "takeRateOfRemaining": 0.50, "realizationPctOfCost": 0.36},
    {"stage": 3, "name": "Wholesaler buyback", "triggerDaysBeforeTravel": 3, "takeRateOfRemaining": 0.60, "realizationPctOfCost": 0.22},
    {"stage": 4, "name": "Write-off", "triggerDaysBeforeTravel": 0, "takeRateOfRemaining": 1.00, "realizationPctOfCost": 0.00},
]


def engineer_features(frame: pd.DataFrame) -> pd.DataFrame:
    result = frame.copy()
    week_angle = 2.0 * np.pi * result["iso_week"].astype(float) / 52.0
    result["week_sin1"] = np.sin(week_angle)
    result["week_cos1"] = np.cos(week_angle)
    result["week_sin2"] = np.sin(2.0 * week_angle)
    result["week_cos2"] = np.cos(2.0 * week_angle)
    result["log_search_volume"] = np.log1p(result["search_volume"].astype(float))
    result["log_look_to_book"] = np.log(result["look_to_book"].clip(lower=0.1).astype(float))
    return result


def build_model(alpha: float) -> Pipeline:
    preprocessor = ColumnTransformer(
        transformers=[
            ("numeric", "passthrough", NUMERIC_FEATURES),
            ("categorical", OneHotEncoder(handle_unknown="ignore", sparse_output=False), CATEGORICAL_FEATURES),
        ],
        remainder="drop",
    )
    estimator = GradientBoostingRegressor(
        loss="quantile",
        alpha=alpha,
        n_estimators=360,
        learning_rate=0.035,
        max_depth=3,
        min_samples_leaf=8,
        subsample=0.90,
        random_state=SEED,
    )
    return Pipeline([("preprocessor", preprocessor), ("estimator", estimator)])


def train_models(train_frame: pd.DataFrame) -> dict[float, Pipeline]:
    models: dict[float, Pipeline] = {}
    for alpha in QUANTILES:
        model = build_model(alpha)
        model.fit(train_frame, train_frame["booked_units"])
        models[alpha] = model
    return models


def predict_quantiles(models: dict[float, Pipeline], frame: pd.DataFrame) -> pd.DataFrame:
    predictions = pd.DataFrame(index=frame.index)
    for alpha in QUANTILES:
        predictions[f"q{int(alpha * 100):02d}"] = models[alpha].predict(frame)
    ordered = predictions[["q10", "q50", "q90"]].to_numpy()
    ordered.sort(axis=1)
    predictions[["q10", "q50", "q90"]] = np.clip(
        ordered,
        0,
        np.repeat(frame["capacity_units"].to_numpy()[:, None], 3, axis=1),
    )
    return predictions


def feature_names(model: Pipeline) -> list[str]:
    return model.named_steps["preprocessor"].get_feature_names_out().tolist()


def build_risk_matrix() -> tuple[list[list[float]], float]:
    size = len(CORRIDOR_ORDER)
    common = 0.50
    matrix = [[1.0 if i == j else common for j in range(size)] for i in range(size)]
    return matrix, 0.50


def corridor_records(planning: pd.DataFrame, history: pd.DataFrame, predictions: pd.DataFrame) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for corridor_id in CORRIDOR_ORDER:
        plan_row = planning[planning["corridor_id"] == corridor_id].iloc[0]
        forecast = predictions.loc[plan_row.name]
        history_corridor = history[history["corridor_id"] == corridor_id]
        cancel_mean = float(history_corridor["cancellation_rate"].mean())
        cancel_std = float(history_corridor["cancellation_rate"].std(ddof=1))
        cancel_sigma = float(np.clip(cancel_std / max(cancel_mean, 1e-6), 0.05, 0.45))
        bucket = "Event Surge" if bool(plan_row["event_flag"]) and float(plan_row["event_intensity"]) >= 0.60 else "Core"
        event_label_value = str(plan_row["event_label"])
        records.append({
            "id": corridor_id,
            "name": str(plan_row["corridor_name"]),
            "inventoryType": str(plan_row["inventory_type"]),
            "origin": None if pd.isna(plan_row["origin"]) else str(plan_row["origin"]),
            "destination": str(plan_row["destination"]),
            "unitLabel": str(plan_row["unit_label"]),
            "bucket": bucket,
            "capacityUnits": int(plan_row["capacity_units"]),
            "forecast": {
                "q10": int(round(float(forecast["q10"]))),
                "q50": int(round(float(forecast["q50"]))),
                "q90": int(round(float(forecast["q90"]))),
                "lookToBook": float(plan_row["look_to_book"]),
                "trailingSoldOutPct": float(plan_row["soldout_rate_trailing_4w"]) * 100.0,
                "eventLabel": None if event_label_value == "none" else event_label_value,
                "eventIntensity": float(plan_row["event_intensity"]),
                "season": str(plan_row["season"]),
            },
            "economics": {
                "wholesaleCostInr": int(plan_row["wholesale_cost_inr"]),
                "spotCostInr": int(plan_row["spot_cost_inr"]),
                "referenceSellPriceInr": int(plan_row["reference_sell_price_inr"]),
                "priceElasticity": PRICE_ELASTICITY[corridor_id],
                "expectedCancellationPct": float(plan_row["cancel_rate_trailing_4w"]) * 100.0,
                "cancelRateSigma": cancel_sigma,
            },
            "supplier": {
                "mode": str(plan_row["supplier_mode"]),
                "contractLeadTimeDays": CONTRACT_LEAD_DAYS[corridor_id],
                "spotLeadTimeDays": SPOT_LEAD_DAYS[corridor_id],
                "apiLatencyHours": float(plan_row["supplier_api_latency_hours"]),
                "spotFillRatePct": float(plan_row["spot_fill_rate"]) * 100.0,
            },
        })
    return records


TRAILING_UPLIFT_WEEKS = 8


def event_surge_uplifts(
    records: list[dict[str, Any]],
    history_raw: pd.DataFrame,
) -> list[dict[str, Any]]:
    """Primary Event Surge uplift per corridor.

    uplift = (planning P50 / same corridor's trailing 8-week mean booked
    units) - 1, where the trailing window is the final 8 historical travel
    weeks (all observable at the procurement decision date; no leakage).
    """
    uplifts: list[dict[str, Any]] = []
    for record in records:
        if record["bucket"] != "Event Surge":
            continue
        corridor_id = record["id"]
        corridor_history = history_raw[history_raw["corridor_id"] == corridor_id]
        trailing = corridor_history.sort_values("travel_week_start").tail(TRAILING_UPLIFT_WEEKS)
        trailing_mean = float(trailing["booked_units"].mean())
        p50 = float(record["forecast"]["q50"])
        uplift_pct = (p50 / trailing_mean - 1.0) * 100.0
        uplifts.append({
            "id": corridor_id,
            "name": record["name"],
            "eventLabel": record["forecast"]["eventLabel"],
            "eventIntensity": record["forecast"]["eventIntensity"],
            "p50": p50,
            "trailingMean": trailing_mean,
            "upliftPct": uplift_pct,
        })
    return uplifts


def print_event_intensity_rank(importance_records: list[dict[str, Any]]) -> None:
    rank = next(
        (index for index, item in enumerate(importance_records, start=1)
         if item["feature"] == "numeric__event_intensity"),
        None,
    )
    if rank is None:
        print("event_intensity: not present in GBDT feature importances")
        return
    importance = importance_records[rank - 1]["importance"]
    print(
        f"event_intensity: GBDT rank {rank} of {len(importance_records)} features, "
        f"importance {importance:.4f}"
    )


def main() -> None:
    if not HISTORICAL_PATH.exists() or not PLANNING_PATH.exists():
        raise RuntimeError("Run ml/generate_dataset.py before training")

    history_raw = pd.read_csv(HISTORICAL_PATH)
    planning_raw = pd.read_csv(PLANNING_PATH)
    history = engineer_features(history_raw)
    planning = engineer_features(planning_raw)

    unique_weeks = np.sort(history["travel_week_start"].unique())
    if len(unique_weeks) <= TEST_WEEKS:
        raise RuntimeError("Dataset does not contain enough weeks for a holdout split")
    test_week_values = unique_weeks[-TEST_WEEKS:]
    train_mask = ~history["travel_week_start"].isin(test_week_values)
    test_mask = history["travel_week_start"].isin(test_week_values)
    train_frame = history.loc[train_mask].copy()
    test_frame = history.loc[test_mask].copy()

    models = train_models(train_frame)
    test_predictions = predict_quantiles(models, test_frame)
    holdout = test_frame[
        ["travel_week_start", "corridor_id", "corridor_name", "capacity_units", "booked_units"]
    ].copy()
    holdout = pd.concat([holdout, test_predictions], axis=1)
    holdout.to_csv(HOLDOUT_PATH, index=False, float_format="%.4f")

    actual = holdout["booked_units"].to_numpy(dtype=float)
    median = holdout["q50"].to_numpy(dtype=float)
    low = holdout["q10"].to_numpy(dtype=float)
    high = holdout["q90"].to_numpy(dtype=float)
    nonzero = actual > 0
    mape = float(np.mean(np.abs(actual[nonzero] - median[nonzero]) / actual[nonzero]) * 100.0)
    mae = float(mean_absolute_error(actual, median))
    r2 = float(r2_score(actual, median))
    coverage = float(np.mean((actual >= low) & (actual <= high)) * 100.0)

    median_model = models[0.50]
    transformed_names = feature_names(median_model)
    importances = median_model.named_steps["estimator"].feature_importances_
    importance_records = [
        {"feature": str(name), "importance": float(value)}
        for name, value in zip(transformed_names, importances, strict=True)
    ]
    importance_records.sort(key=lambda item: (-item["importance"], item["feature"]))

    planning_predictions = predict_quantiles(models, planning)
    planning.reset_index(drop=True, inplace=True)
    planning_predictions.index = planning.index

    correlation_matrix, common_weight = build_risk_matrix()
    records = corridor_records(planning, history_raw, planning_predictions)
    artifact = {
        "schemaVersion": "1.0.0",
        "provenance": {
            "source": "synthetic",
            "rows": int(len(history_raw)),
            "seed": 20260201,
            "trainWeeks": [str(train_frame["travel_week_start"].min()), str(train_frame["travel_week_start"].max())],
            "testWeeks": [str(test_frame["travel_week_start"].min()), str(test_frame["travel_week_start"].max())],
        },
        "model": {
            "estimator": "GradientBoostingRegressor",
            "loss": "quantile",
            "quantiles": list(QUANTILES),
            "features": transformed_names,
            "holdout": {
                "mapePct": mape,
                "maeUnits": mae,
                "r2": r2,
                "intervalCoverage80Pct": coverage,
            },
            "featureImportances": importance_records,
        },
        "plan": {
            "horizonStart": str(planning_raw["travel_week_start"].iloc[0]),
            "horizonEnd": str((pd.Timestamp(planning_raw["travel_week_start"].iloc[0]) + pd.Timedelta(days=6)).date()),
            "horizonDays": 7,
            "currency": "INR",
            "defaultBudgetInr": 5000000,
            "prebuyShare": 0.8,
            "cvarCapPct": 5.8,
            "cvarTailAlpha": 0.05,
            "mcPaths": 5000,
            "mcSeed": 20260201,
        },
        "corridors": records,
        "waterfall": WATERFALL,
        "risk": {
            "correlationMatrix": correlation_matrix,
            "commonShockWeight": common_weight,
        },
    }

    ARTIFACT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with ARTIFACT_PATH.open("w", encoding="utf-8", newline="\n") as file:
        json.dump(artifact, file, indent=2, sort_keys=True, allow_nan=False)
        file.write("\n")

    print(f"Holdout rows: {len(holdout)}")
    print(f"MAPE: {mape:.2f}% | MAE: {mae:.2f} | R2: {r2:.3f} | 80% coverage: {coverage:.1f}%")
    print(f"Wrote {ARTIFACT_PATH.relative_to(ROOT)}")
    print(f"Wrote {HOLDOUT_PATH.relative_to(ROOT)}")

    print_event_intensity_rank(importance_records)
    uplifts = event_surge_uplifts(records, history_raw)
    for item in uplifts:
        print(
            f"Event Surge {item['id']} ({item['name']}; {item['eventLabel']}, "
            f"intensity {item['eventIntensity']:.3f}): planning P50 {item['p50']:.0f} vs "
            f"trailing {TRAILING_UPLIFT_WEEKS}-week mean {item['trailingMean']:.1f} booked units "
            f"-> primary uplift {item['upliftPct']:+.1f}%"
        )


if __name__ == "__main__":
    main()
