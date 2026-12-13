"""Evaluate short-history price candidates. No production model is exported."""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from .load_to_db import CONTEXT, CSV_PATH, load_and_clean

FEATURES = ["lag1", "rolling3", "volatility3", "gap_days", "prior_count", "weekday"]


def prepare(frame):
    frame = frame.sort_values("date").reset_index(drop=True)
    frame["day"] = pd.to_datetime(frame["date"])
    groups = frame.groupby(CONTEXT, sort=False)
    frame["lag1"] = groups["modal_price"].shift()
    frame["rolling3"] = groups["modal_price"].transform(lambda prices: prices.shift().rolling(3, min_periods=1).mean())
    frame["volatility3"] = groups["modal_price"].transform(lambda prices: prices.shift().rolling(3, min_periods=1).std(ddof=0))
    frame["gap_days"] = (frame["day"] - groups["day"].shift()).dt.days
    frame["prior_count"] = groups.cumcount()
    frame["weekday"] = frame["day"].dt.dayofweek
    return frame.loc[frame["gap_days"].eq(1)].copy()


def metrics(actual, prediction):
    return {
        "mae": float(mean_absolute_error(actual, prediction)),
        "rmse": float(np.sqrt(mean_squared_error(actual, prediction))),
        "r2": float(r2_score(actual, prediction)),
    }


def served_baseline(frame, cutoff, include_variety):
    keys = CONTEXT[:5] if include_variety else CONTEXT[:4]
    daily = frame.groupby([*keys, "date"], as_index=False)["modal_price"].median()
    daily["day"] = pd.to_datetime(daily["date"])
    daily = daily.sort_values("day")
    groups = daily.groupby(keys, sort=False)
    daily["previous_price"] = groups["modal_price"].shift()
    consecutive = daily["day"].sub(groups["day"].shift()).dt.days.eq(1)
    holdout = daily.loc[consecutive & daily["date"].ge(cutoff)]
    scores = metrics(holdout["modal_price"], holdout["previous_price"]) if len(holdout) >= 2 else {}
    return {"test_rows": len(holdout), **scores}


def evaluate(source):
    clean = load_and_clean(source)
    days = sorted(clean["date"].unique())
    if len(days) < 4:
        raise ValueError("Need at least four distinct source dates to compare candidates across a chronological split.")
    features = prepare(clean)
    cutoff = days[-2]
    train = features.loc[features["date"] < cutoff]
    test = features.loc[features["date"] >= cutoff]
    if len(train) < 2 or len(test) < 2:
        raise ValueError("Insufficient consecutive market-day observations on one side of the split.")
    comparison = test[[*CONTEXT, "date", "modal_price", "lag1"]].rename(
        columns={"modal_price": "actual", "lag1": "last_observation"})
    estimators = {
        "gradient_boosting": GradientBoostingRegressor(loss="huber", max_depth=2, random_state=42),
        "random_forest": RandomForestRegressor(n_estimators=100, min_samples_leaf=12, random_state=42, n_jobs=2),
    }
    try:
        from xgboost import XGBRegressor
    except ImportError:
        pass
    else:
        estimators["xgboost"] = XGBRegressor(n_estimators=100, max_depth=3, learning_rate=.05,
                                             reg_lambda=5, random_state=42, n_jobs=2)
    target = np.log(train["modal_price"] / train["lag1"])
    for name, model in estimators.items():
        model.fit(train[FEATURES], target)
        comparison[name] = test["lag1"] * np.exp(model.predict(test[FEATURES]))
    scores = {name: metrics(comparison["actual"], comparison[name])
              for name in ["last_observation", *estimators]}
    return {
        "source_days": days, "clean_quotes": len(clean), "test_start": cutoff,
        "train_rows": len(train), "test_rows": len(test), "test_rows_by_date": test["date"].value_counts().to_dict(),
        "metrics": scores,
        "served_baseline": {"with_variety": served_baseline(clean, cutoff, include_variety=True),
                            "all_varieties": served_baseline(clean, cutoff, include_variety=False)},
    }, comparison


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, default=CSV_PATH)
    parser.add_argument("--actual-vs-predicted", type=Path)
    args = parser.parse_args()
    report, comparison = evaluate(args.csv)
    if args.actual_vs_predicted:
        comparison.to_csv(args.actual_vs_predicted, index=False)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
