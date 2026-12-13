import logging
import os
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .train import ARTIFACT, DATA_PATH, FEATURES

logger = logging.getLogger(__name__)
app = FastAPI(title="FutureCrop Crop Recommendation")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("FUTURECROP_CORS_ORIGINS", "*").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class PredictionInput(BaseModel):
    class Config:
        extra = "forbid"
        allow_inf_nan = False
    N: float = Field(ge=0, le=200)
    P: float = Field(ge=0, le=200)
    K: float = Field(ge=0, le=205)
    temperature: float = Field(ge=-10, le=50, description="Temperature in Celsius")
    humidity: float = Field(ge=0, le=100)
    ph: float = Field(ge=0, le=14)
    rainfall: float = Field(ge=0, le=500, description="Rainfall in millimetres")


class Recommendation(BaseModel):
    crop: str
    confidence: float


class PredictionResponse(BaseModel):
    status: str
    recommendations: list[Recommendation]


def load_pipeline():
    path = Path(os.environ.get("CROP_MODEL_PATH", ARTIFACT))
    try:
        model = joblib.load(path)
        if list(model.feature_names_in_) != FEATURES:
            raise ValueError("Unexpected crop model input fields.")
        return model
    except Exception:
        logger.exception("Could not load the crop model")
        return None


model = load_pipeline()


@app.post("/predict", response_model=PredictionResponse)
def predict(input_data: PredictionInput):
    if model is None:
        raise HTTPException(503, "Crop recommendation model is unavailable.")
    features = pd.DataFrame([{name: getattr(input_data, name) for name in FEATURES}], columns=FEATURES)
    probabilities = model.predict_proba(features)[0]
    ranked = np.argsort(-probabilities, kind="stable")
    return PredictionResponse(status="success", recommendations=[
        Recommendation(crop=model.classes_[i], confidence=round(float(probabilities[i]) * 100, 2))
        for i in ranked[:3] if probabilities[i] > 0
    ])


@app.get("/health")
def health(response: Response):
    ready = model is not None
    if not ready:
        response.status_code = 503
    return {"status": "healthy" if ready else "unavailable", "model_loaded": ready,
            "scaler_loaded": ready, "data_loaded": DATA_PATH.is_file()}


@app.get("/")
def home():
    return {"message": "FutureCrop crop recommendation API is running."}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", 8000)))
