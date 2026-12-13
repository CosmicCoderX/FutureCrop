"""Market history and one-day persistence forecasts."""
import json
import logging
import os
import sqlite3
from contextlib import closing
from datetime import date as Date, datetime, timedelta
from pathlib import Path
from statistics import median
from zoneinfo import ZoneInfo

from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, constr

from .load_to_db import DB_PATH as DEFAULT_DB_PATH
from .seasonal_wpi import ARTIFACT as WPI_ARTIFACT

DB_PATH = Path(os.environ.get("PRICE_DB_PATH", DEFAULT_DB_PATH))
UNIT = "INR/quintal"
MARKET_TIMEZONE = ZoneInfo("Asia/Kolkata")
FORECAST_METHOD = "last_observation"
logger = logging.getLogger(__name__)
app = FastAPI(title="FutureCrop Market Prices")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("FUTURECROP_CORS_ORIGINS", "*").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
MarketText = constr(strip_whitespace=True, min_length=1, max_length=160)


class PredictionContext(BaseModel):
    commodity: MarketText
    state: MarketText
    market: MarketText
    district: MarketText | None = None
    variety: MarketText | None = None
    date: Date | None = None
    historical_replay: bool = False


def market_today():
    return datetime.now(MARKET_TIMEZONE).date()


def query(sql, params=()):
    try:
        uri = Path(DB_PATH).resolve().as_uri() + "?mode=ro"
        with closing(sqlite3.connect(uri, uri=True, timeout=2)) as con:
            return con.execute(sql, params).fetchall()
    except sqlite3.Error as error:
        logger.warning("Observed market price database is unavailable: %s", error)
        raise HTTPException(503, "Market history unavailable. Import the observed price CSV.") from None


def context_rows(commodity, state, market, district, variety, date, limit):
    if district is None:
        districts = query(
            "SELECT DISTINCT district FROM observed_prices WHERE commodity=? AND state=? AND market=?",
            (commodity, state, market),
        )
        if len(districts) > 1:
            raise HTTPException(422, "Select a district to distinguish markets with the same name.")
    cutoff = date.isoformat() if date else None
    rows = query(
        """
        SELECT date, modal_price FROM observed_prices
        WHERE commodity=? AND state=? AND market=?
          AND (? IS NULL OR district=?) AND (? IS NULL OR variety=?)
          AND (? IS NULL OR date<?)
        ORDER BY date DESC
        """,
        (commodity, state, market, district, district, variety, variety, cutoff, cutoff),
    )
    values = {}
    for day, price in rows:
        if day not in values and len(values) == limit:
            break
        values.setdefault(day, []).append(price)
    return [(day, median(prices)) for day, prices in reversed(list(values.items()))]


@app.get("/welcome")
def welcome():
    return {"message": "Welcome to the FutureCrop market price API."}


def wpi_data():
    try:
        return json.loads(WPI_ARTIFACT.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        logger.warning("Monthly WPI forecasts could not be loaded", exc_info=True)
        raise HTTPException(503, "Monthly WPI forecasts are unavailable.") from None


@app.get("/wpi/crops")
def wpi_crops():
    return {"crops": list(wpi_data()["crops"])}


@app.get("/wpi/forecast")
def wpi_forecast(crop: MarketText):
    data = wpi_data()
    match = next((name for name in data["crops"] if name.casefold() == crop.casefold()), None)
    if match is None:
        raise HTTPException(404, "This crop has no monthly WPI data.")
    return {"crop": match, "source": data["source"], "unit": data["unit"], **data["crops"][match]}


@app.get("/health")
def health(response: Response):
    try:
        count, latest = query("SELECT COUNT(*), MAX(date) FROM observed_prices")[0]
    except HTTPException:
        response.status_code = 503
        return {"ok": False, "db": False, "forecast_available": False}
    today = market_today()
    return {"ok": bool(count), "db": True, "observations": count, "latest_date": latest,
            "forecast_available": latest in (today.isoformat(), (today - timedelta(days=1)).isoformat()),
            "historical_replay_available": bool(latest and latest < today.isoformat()),
            "forecast_method": FORECAST_METHOD}


@app.get("/models")
def models():
    return {"models": [FORECAST_METHOD], "count": 1, "source": "persistence_baseline",
            "commodities": [row[0] for row in query(
                "SELECT DISTINCT commodity FROM observed_prices ORDER BY commodity")],
            "forecast_horizon_days": 1}


@app.get("/states")
def states(commodity: MarketText):
    rows = query("SELECT DISTINCT state FROM observed_prices WHERE commodity=? ORDER BY state", (commodity,))
    return {"commodity": commodity, "states": [row[0] for row in rows]}


@app.get("/districts")
def districts(commodity: MarketText, state: MarketText):
    rows = query("SELECT DISTINCT district FROM observed_prices WHERE commodity=? AND state=? ORDER BY district",
                 (commodity, state))
    return {"districts": [row[0] for row in rows]}


@app.get("/markets")
def markets(commodity: MarketText, state: MarketText, district: MarketText | None = None):
    rows = query(
        """SELECT DISTINCT market FROM observed_prices
           WHERE commodity=? AND state=? AND (? IS NULL OR district=?) ORDER BY market""",
        (commodity, state, district, district),
    )
    return {"commodity": commodity, "state": state, "markets": [row[0] for row in rows]}


@app.get("/varieties")
def varieties(commodity: MarketText, state: MarketText, district: MarketText, market: MarketText):
    rows = query(
        """SELECT DISTINCT variety FROM observed_prices
           WHERE commodity=? AND state=? AND district=? AND market=? ORDER BY variety""",
        (commodity, state, district, market),
    )
    return {"varieties": [row[0] for row in rows]}


@app.get("/series_by_context")
def series(commodity: MarketText, state: MarketText, market: MarketText, date: Date | None = None,
           limit: int = Query(30, ge=1, le=365), district: MarketText | None = None,
           variety: MarketText | None = None):
    rows = context_rows(commodity, state, market, district, variety, date, limit)
    return {"commodity": commodity, "state": state, "market": market, "district": district,
            "variety": variety, "unit": UNIT, "aggregation": "daily median of reported modal prices",
            "dates": [day for day, _ in rows], "prices": [price for _, price in rows]}


@app.post("/predict_by_context")
def predict(context: PredictionContext):
    today = market_today()
    tomorrow = today + timedelta(days=1)
    if context.historical_replay and context.date and context.date >= today:
        raise HTTPException(422, "Choose a past date for historical replay.")
    if not context.historical_replay and context.date not in (None, today, tomorrow):
        raise HTTPException(422, "Choose today or tomorrow for a current estimate, or use historical replay.")

    cutoff = context.date or (today - timedelta(days=1) if context.historical_replay else tomorrow)
    rows = context_rows(context.commodity, context.state, context.market, context.district,
                        context.variety, cutoff, 1)
    if not rows:
        raise HTTPException(422, "No observed price history for this selection before the requested date.")
    source, price = rows[0]
    next_day = Date.fromisoformat(source) + timedelta(days=1)
    target = context.date or next_day
    if not context.historical_replay and target < today:
        raise HTTPException(422, f"A current estimate needs a quote from today or yesterday. Latest eligible quote: {source}.")
    if target != next_day:
        raise HTTPException(422, f"No observed price for the day before {target}. Latest eligible quote: {source}.")
    return {"mode": "historical_replay" if context.historical_replay else "live_next_day",
            "method": FORECAST_METHOD, "target_date": target, "observation_date": source,
            "estimated_modal_price": price, "unit": UNIT, "commodity": context.commodity,
            "state": context.state, "district": context.district, "market": context.market,
            "variety": context.variety}
