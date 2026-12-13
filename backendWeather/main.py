"""Independent station-based rain classification and OpenWeather services."""
import logging
import os
from pathlib import Path
from typing import Literal

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, constr

from .config.settings import openweather_api_key
from .train_rain import ARTIFACT, DIRECTIONS, FEATURES
from .utils.weather_utils import city_to_latlon, current_weather, fetch_aqi, forecast_weather

STATIC = Path(__file__).resolve().parent / "static"
logger = logging.getLogger(__name__)
app = FastAPI(title="FutureCrop Weather")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("FUTURECROP_CORS_ORIGINS", "*").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
app.mount("/static", StaticFiles(directory=STATIC), name="static")

City = constr(strip_whitespace=True, min_length=1, max_length=120)
WindDirection = Literal["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
                        "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]


class CityRequest(BaseModel):
    city: City


class StationMeasurements(BaseModel):
    MinTemp: float = Field(ge=-50, le=60, description="Daily minimum temperature in Celsius")
    MaxTemp: float = Field(ge=-50, le=65, description="Daily maximum temperature in Celsius")
    WindGustDir: WindDirection
    WindGustSpeed: float = Field(ge=0, le=250, description="Maximum gust in km/h")
    Humidity: float = Field(ge=0, le=100, description="Relative humidity percent")
    Pressure: float = Field(ge=800, le=1100, description="Atmospheric pressure in hPa")
    Temp: float = Field(ge=-50, le=65, description="Observed temperature in Celsius")


def load_model():
    try:
        model = joblib.load(Path(os.getenv("WEATHER_MODEL_PATH", ARTIFACT)))
        trained_directions = model[0].named_transformers_["wind_direction"].categories_[0]
        if list(model.feature_names_in_) != FEATURES or set(trained_directions) != set(DIRECTIONS):
            raise ValueError("Weather model preprocessing does not match the API.")
        return model
    except Exception:
        logger.exception("Could not load the weather ML model")
        return None


rain_model = load_model()


@app.get("/health")
def health():
    return {"ml_ready": rain_model is not None, "openweather_configured": bool(openweather_api_key()),
            "ml_outputs": ["rain_tomorrow"], "hourly_ml_available": False}


@app.post("/predict/ml")
def predict_ml(data: StationMeasurements):
    if not data.MinTemp <= data.Temp <= data.MaxTemp:
        raise HTTPException(422, "Observed temperature must be between the daily minimum and maximum.")
    if rain_model is None:
        raise HTTPException(503, "The rain prediction model is unavailable.")
    frame = pd.DataFrame([{name: getattr(data, name) for name in FEATURES}], columns=FEATURES)
    return {"source": "station_rain_model", "RainTomorrow": rain_model.predict(frame)[0]}


def location(city, lat, lon):
    if city and lat is None and lon is None:
        return city_to_latlon(city)
    if city is None and lat is not None and lon is not None:
        return lat, lon, None
    raise HTTPException(422, "Provide a city or both latitude and longitude.")


def media(description):
    options = [
        ("thunder", "thunder", "thunder"), ("snow", "snow", "snowy-3"),
        ("drizzle", "drizzle", "rainy-2"), ("rain", "rain", "rainy-4"),
        ("mist", "mist", "weather_sunset"), ("fog", "fog", "weather_sunset"),
        ("haze", "haze", "weather_sunset"), ("overcast", "cloudy", "cloudy"),
        ("cloud", "cloudy", "cloudy-day-3"),
    ]
    _, video, icon = next((x for x in options if x[0] in description.lower()), ("", "clear", "day"))
    video_path = f"backgrounds/bg_{video}.mp4"
    return {"background_video": f"/static/{video_path}" if (STATIC / video_path).is_file() else None,
            "animated_icon": f"/static/animated_weather_icon/{icon}.svg"}


def current_response(lat, lon, city):
    result = current_weather(lat, lon)
    return {**result, **media(result["current"]["description"]), "source": "openweather_current",
            "coords": {"lat": lat, "lon": lon}, "city": city, "aqi": fetch_aqi(lat, lon)}


@app.get("/weather/current")
def current(city: City | None = None, lat: float | None = Query(None, ge=-90, le=90),
            lon: float | None = Query(None, ge=-180, le=180)):
    return current_response(*location(city, lat, lon))


@app.get("/weather/forecast")
def forecast(city: City | None = None, lat: float | None = Query(None, ge=-90, le=90),
             lon: float | None = Query(None, ge=-180, le=180)):
    latitude, longitude, name = location(city, lat, lon)
    return {"source": "openweather_forecast", "city": name, "interval_hours": 3,
            "forecast": forecast_weather(latitude, longitude)}


@app.post("/predict")
def legacy_city_search(request: CityRequest):
    """Compatibility route for city lookup. ML uses POST /predict/ml."""
    return current_response(*location(request.city, None, None))
