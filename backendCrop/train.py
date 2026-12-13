"""Refit and evaluate the crop recommendation pipeline from the repository CSV."""
import json
from pathlib import Path

import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score, top_k_accuracy_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

BASE = Path(__file__).resolve().parent
DATA_PATH = BASE / "Crop_recommendation.csv"
ARTIFACT = BASE / "crop_pipeline.joblib"
FEATURES = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]


def main():
    data = pd.read_csv(DATA_PATH).drop_duplicates()
    if data.duplicated(subset=FEATURES).any():
        raise ValueError("Deduplicate conflicting crop labels before fitting.")
    x, y = data[FEATURES], data["label"]
    train_x, test_x, train_y, test_y = train_test_split(x, y, test_size=.2, stratify=y, random_state=42)
    model = make_pipeline(StandardScaler(), RandomForestClassifier(n_estimators=200, random_state=42, n_jobs=1))
    model.fit(train_x, train_y)
    probabilities = model.predict_proba(test_x)
    print(json.dumps({
        "training_rows": len(train_x), "holdout_rows": len(test_x), "classes": len(model.classes_),
        "accuracy": accuracy_score(test_y, model.predict(test_x)),
        "macro_f1": f1_score(test_y, model.predict(test_x), average="macro"),
        "top_3_accuracy": top_k_accuracy_score(test_y, probabilities, k=3, labels=model.classes_),
    }, indent=2))
    # Keep the independently tested fit, including its fitted scaler.
    joblib.dump(model, ARTIFACT, compress=3)


if __name__ == "__main__":
    main()
