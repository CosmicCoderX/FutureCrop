"""OpenWeather HTTP integration. Never include the credential in returned errors."""
from datetime import datetime, timezone, timedelta

import requests
from fastapi import HTTPException

from ..config.settings import openweather_api_key
from ..train_rain import DIRECTIONS

BASE = "https://api.openweathermap.org"


def get_openweather(endpoint, **params):
    key = openweather_api_key()
    if not key:
        raise HTTPException(503, "OpenWeather is unavailable because its API key is missing.")
    try:
        response = requests.get(BASE + endpoint, params={**params, "appid": key}, timeout=(3, 6))
    except requests.Timeout:
        raise HTTPException(504, "OpenWeather timed out.") from None
    except requests.RequestException:
        raise HTTPException(502, "Could not reach OpenWeather.") from None

    if response.status_code in (401, 403):
        raise HTTPException(503, "OpenWeather rejected the configured API key or subscription.")
    if response.status_code == 404:
        raise HTTPException(404, "Location unavailable from OpenWeather.")
    if response.status_code == 429:
        raise HTTPException(429, "OpenWeather rate limit reached. Try again later.")
    if not response.ok:
        raise HTTPException(502, "OpenWeather returned an upstream error.")
    try:
        return response.json()
    except ValueError:
        raise HTTPException(502, "OpenWeather returned an unreadable response.") from None


def city_to_latlon(city):
    locations = get_openweather("/geo/1.0/direct", q=city, limit=1)
    if locations == []:
        raise HTTPException(404, "City not found. Try entering the city and country code.")
    try:
        location = locations[0]
        return float(location["lat"]), float(location["lon"]), location["name"]
    except (TypeError, ValueError, KeyError, IndexError):
        raise HTTPException(502, "OpenWeather returned an invalid location.") from None


def local_timestamp(timestamp, offset):
    return datetime.fromtimestamp(timestamp, timezone(timedelta(seconds=offset)))


def time_fields(timestamp, offset):
    stamp = local_timestamp(timestamp, offset)
    return {"time": stamp.strftime("%I:%M %p"), "date": stamp.strftime("%d %b %Y"),
            "day": stamp.strftime("%A"), "timestamp": stamp.isoformat()}


def rainfall_rate(rate):
    if rate is None:
        return None
    for maximum, label in [(0, "No rain"), (2.5, "Light rain"), (7.5, "Moderate rain"), (50, "Heavy rain")]:
        if rate <= maximum:
            return label
    return "Violent rain"


def current_weather(lat, lon):
    data = get_openweather("/data/2.5/weather", lat=lat, lon=lon, units="metric")
    try:
        main = data["main"]
        wind = data.get("wind", {})
        system = data.get("sys", {})
        rain = data.get("rain", {})
        hours = 1 if "1h" in rain else 3 if "3h" in rain else None
        amount = None if hours is None else float(rain[f"{hours}h"])
        offset = data.get("timezone", 0)
        direction = wind.get("deg")
        return {
            "country": system.get("country"),
            "current_datetime": time_fields(data["dt"], offset),
            "current": {
                "Temp": main["temp"], "MinTemp": main.get("temp_min"), "MaxTemp": main.get("temp_max"),
                "Humidity": main["humidity"], "Pressure": main["pressure"], "feels_like": main.get("feels_like"),
                "wind_speed_m_s": wind.get("speed"), "wind_gust_m_s": wind.get("gust"),
                "wind_direction": None if direction is None else DIRECTIONS[int((direction / 22.5) + .5) % 16],
                "description": data["weather"][0]["description"],
                "sunrise": time_fields(system["sunrise"], offset)["time"] if system.get("sunrise") else None,
                "sunset": time_fields(system["sunset"], offset)["time"] if system.get("sunset") else None,
                "precipitation_mm": amount,
                "precipitation_period_hours": hours,
                "rain_intensity": rainfall_rate(amount / hours) if hours else None,
            },
        }
    except (ValueError, TypeError, KeyError, IndexError, OverflowError):
        raise HTTPException(502, "OpenWeather returned incomplete current conditions.") from None


def forecast_weather(lat, lon):
    data = get_openweather("/data/2.5/forecast", lat=lat, lon=lon, units="metric", cnt=5)
    try:
        offset = data["city"].get("timezone", 0)
        forecast = []
        for item in data["list"]:
            clock = time_fields(item["dt"], offset)
            forecast.append({
                **clock, "hour": clock["time"], "temperature": item["main"]["temp"],
                "humidity": item["main"]["humidity"], "pressure": item["main"]["pressure"],
                "description": item["weather"][0]["description"], "wind_speed_m_s": item.get("wind", {}).get("speed"),
                "precipitation_probability": item.get("pop"),
                "precipitation_mm_3h": item.get("rain", {}).get("3h"),
            })
        if not forecast:
            raise ValueError("empty forecast")
        return forecast
    except (ValueError, TypeError, KeyError, IndexError, OverflowError):
        raise HTTPException(502, "OpenWeather returned an invalid forecast.") from None


def fetch_aqi(lat, lon):
    try:
        data = get_openweather("/data/2.5/air_pollution", lat=lat, lon=lon)["list"][0]
        index = data["main"]["aqi"]
        statuses = {1: "good", 2: "fair", 3: "moderate", 4: "poor", 5: "very poor"}
        return {"index": index, "status": statuses[index], "pm25": data["components"].get("pm2_5"),
                "pm10": data["components"].get("pm10"), "o3": data["components"].get("o3")}
    except (HTTPException, KeyError, TypeError, IndexError):
        return None
