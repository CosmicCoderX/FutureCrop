"""Train a standalone next-day rain classifier from observed station-style inputs."""
import json
from pathlib import Path

import joblib
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, balanced_accuracy_score, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

BASE = Path(__file__).resolve().parent
ARTIFACT = BASE / "models" / "rain_pipeline.joblib"
NUMERIC = ["MinTemp", "MaxTemp", "WindGustSpeed", "Humidity", "Pressure", "Temp"]
FEATURES = [*NUMERIC, "WindGustDir"]
DIRECTIONS = ("N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
              "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW")


def main():
    data = pd.read_csv(BASE / "weather.csv").dropna().drop_duplicates()
    data = data.loc[data["Temp"].between(data["MinTemp"], data["MaxTemp"])]
    if data.duplicated(subset=FEATURES).any():
        raise ValueError("Deduplicate conflicting rain labels before fitting.")
    x, y = data[FEATURES], data["RainTomorrow"]
    train_x, test_x, train_y, test_y = train_test_split(x, y, test_size=.25, stratify=y, random_state=42)
    features = ColumnTransformer([
        ("station_measurements", StandardScaler(), NUMERIC),
        ("wind_direction", OneHotEncoder(handle_unknown="error"), ["WindGustDir"]),
    ])
    model = make_pipeline(features, LogisticRegression(class_weight="balanced", random_state=42))
    model.fit(train_x, train_y)
    predicted = model.predict(test_x)
    print(json.dumps({
        "training_rows": len(train_x), "holdout_rows": len(test_x),
        "accuracy": accuracy_score(test_y, predicted),
        "balanced_accuracy": balanced_accuracy_score(test_y, predicted),
        "rain_f1": f1_score(test_y, predicted, pos_label="Yes"),
        "confusion_matrix_no_yes": confusion_matrix(test_y, predicted, labels=["No", "Yes"]).tolist(),
        "majority_baseline_accuracy": accuracy_score(test_y, [train_y.mode()[0]] * len(test_y)),
    }, indent=2))
    joblib.dump(model, ARTIFACT, compress=3)


if __name__ == "__main__":
    main()
