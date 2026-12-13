"""Build monthly WPI forecasts from the Crop_Prediction-master CSVs."""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.tree import DecisionTreeRegressor

ARTIFACT = Path(__file__).parent / "models" / "seasonal_wpi.json"
HORIZON = 12
METHODS = ("last_value", "seasonal_naive", "seasonal_ridge", "decision_tree")


def read_series(path):
    frame = pd.read_csv(path)
    frame.columns = frame.columns.str.strip().str.lower()
    frame.index = pd.PeriodIndex.from_fields(year=frame["year"], month=frame["month"], freq="M")
    frame = frame[["rainfall", "wpi"]].sort_index()
    expected = pd.period_range(frame.index.min(), frame.index.max(), freq="M")
    if (len(frame) < 60 or not frame.index.equals(expected)
            or not np.isfinite(frame.to_numpy(dtype=float)).all()
            or frame["wpi"].le(0).any() or frame["rainfall"].lt(0).any()):
        raise ValueError(f"{path.name} needs at least 60 consecutive months of valid WPI and rainfall.")
    return frame


def forecast(train, future, method):
    values = train["wpi"].to_numpy()
    if method == "last_value":
        return np.repeat(values[-1], len(future))
    if method == "seasonal_naive":
        return values[-HORIZON:][:len(future)]

    climatology = train.groupby(train.index.month)["rainfall"].mean()
    future_rain = climatology.reindex(future.month).to_numpy()
    if method == "decision_tree":
        model = DecisionTreeRegressor(max_depth=8, random_state=42)
        model.fit(np.column_stack((train.index.year, train.index.month, train["rainfall"])), values)
        return model.predict(np.column_stack((future.year, future.month, future_rain)))

    def features(months, rainfall):
        trend = (months.asi8 - train.index[-1].ordinal) / 12
        angle = 2 * np.pi * months.month / 12
        return np.column_stack((trend, np.sin(angle), np.cos(angle), np.asarray(rainfall) / 100))

    model = Ridge(alpha=2)
    model.fit(features(train.index, train["rainfall"]), np.log(values))
    return np.exp(model.predict(features(future, future_rain)))


def score(actual, estimate):
    error = np.asarray(estimate) - np.asarray(actual)
    return {"mae": round(float(np.abs(error).mean()), 2),
            "rmse": round(float(np.sqrt(np.square(error).mean())), 2)}


def build(folder):
    folder = folder / "static" if (folder / "static").is_dir() else folder
    files = sorted(folder.glob("*.csv"))
    if not files:
        raise ValueError(f"No monthly CSVs found in {folder}")
    crops = {}
    for path in files:
        series = read_series(path)
        development, holdout = series.iloc[:-HORIZON], series.iloc[-HORIZON:]
        # Two 12-month development periods choose the model before seeing the holdout.
        losses = {}
        for method in METHODS:
            errors = []
            for start in (len(development) - 24, len(development) - 12):
                target = development.iloc[start:start + HORIZON]
                predicted = forecast(development.iloc[:start], target.index, method)
                errors.extend(abs(target["wpi"].to_numpy() - predicted))
            losses[method] = float(np.mean(errors))
        selected = min(losses, key=losses.get)
        predicted = {method: forecast(development, holdout.index, method) for method in METHODS}
        future = pd.period_range(series.index[-1] + 1, periods=HORIZON, freq="M")
        crops[path.stem] = {
            "method": selected,
            "observed_from": str(series.index[0]),
            "observed_through": str(series.index[-1]),
            "backtest": [
                {"month": str(month), "actual": float(actual), "estimate": round(float(estimate), 2),
                 "baseline": round(float(development["wpi"].iloc[-1]), 2)}
                for month, actual, estimate in zip(holdout.index, holdout["wpi"], predicted[selected])
            ],
            "holdout_scores": {method: score(holdout["wpi"], values) for method, values in predicted.items()},
            "projection": [
                {"month": str(month), "estimate": round(float(estimate), 2),
                 "baseline": round(float(series["wpi"].iloc[-1]), 2)}
                for month, estimate in zip(future, forecast(series, future, selected))
            ],
        }
    return {"unit": "WPI index points", "source": "Crop_Prediction-master", "crops": crops}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Folder containing static/ or the source CSVs")
    args = parser.parse_args()
    artifact = build(args.source)
    ARTIFACT.write_text(json.dumps(artifact, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    print(f"Built WPI forecasts for {len(artifact['crops'])} crops in {ARTIFACT}")


if __name__ == "__main__":
    main()
