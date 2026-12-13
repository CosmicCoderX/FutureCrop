import csv
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import date
from pathlib import Path
from unittest.mock import Mock, patch

import requests
from fastapi.testclient import TestClient

from backendCrop import app as crop
from backendPrice import app as price
from backendPrice.load_to_db import CSV_PATH, SCHEMA, import_prices
from backendWeather import main as weather

RICE = dict(N=90, P=42, K=43, temperature=20.88, humidity=82, ph=6.5, rainfall=202.94)
STATION = dict(MinTemp=13.7, MaxTemp=23.4, WindGustDir="NW", WindGustSpeed=85,
               Humidity=69, Pressure=1007.2, Temp=20.2)
MARKET = dict(commodity="Brinjal", state="Gujarat", district="Amreli", market="Damnagar", variety="Other")
OBSERVATION = {
    "main": {"temp": 23, "humidity": 78, "pressure": 1012, "feels_like": 25},
    "wind": {"speed": 3, "gust": 5, "deg": 90},
    "weather": [{"description": "light rain"}], "rain": {"3h": 6},
    "sys": {"country": "IN", "sunrise": 1700000000, "sunset": 1700040000},
    "dt": 1700003600, "timezone": 19800,
}
FORECAST = {
    "city": {"timezone": 19800},
    "list": [{"dt": 1700014400, "main": {"temp": 22, "humidity": 83, "pressure": 1014},
              "weather": [{"description": "light rain"}], "pop": .7, "rain": {"3h": 3}}],
}


def upstream(data=None, status=200):
    return Mock(status_code=status, ok=status < 400, json=Mock(return_value=data))


class CropTests(unittest.TestCase):
    client = TestClient(crop.app)

    def test_routes_and_real_inputs(self):
        for path in ("/", "/docs", "/openapi.json", "/health"):
            self.assertEqual(self.client.get(path).status_code, 200)
        cases = (("rice", RICE),
                 ("chickpea", dict(N=40, P=72, K=77, temperature=17, humidity=17, ph=7.4, rainfall=78)),
                 ("grapes", dict(N=25, P=130, K=205, temperature=21, humidity=82, ph=6, rainfall=68)))
        for expected, payload in cases:
            with self.subTest(expected=expected):
                response = self.client.post("/predict", json=payload)
                self.assertEqual(response.status_code, 200)
                ranked = response.json()["recommendations"]
                self.assertEqual(ranked[0]["crop"], expected)
                scores = [entry["confidence"] for entry in ranked]
                self.assertEqual(scores, sorted(scores, reverse=True))
                self.assertTrue(all(0 < score <= 100 for score in scores))
        self.assertEqual(self.client.get("/predict").status_code, 405)

    def test_validation_and_missing_artifact_or_dataset(self):
        for payload in ({}, {**RICE, "humidity": 101}, {**RICE, "ph": -1},
                        {**RICE, "rainfall": "NaN"}, {**RICE, "N": "invalid"}):
            self.assertEqual(self.client.post("/predict", json=payload).status_code, 422)
        with patch.object(crop, "model", None):
            self.assertEqual(self.client.get("/health").status_code, 503)
            self.assertEqual(self.client.post("/predict", json=RICE).status_code, 503)
        with patch.object(crop, "DATA_PATH", Path("absent.csv")):
            self.assertFalse(self.client.get("/health").json()["data_loaded"])
            self.assertEqual(self.client.post("/predict", json=RICE).status_code, 200)

    def test_browser_preflight(self):
        response = self.client.options("/predict", headers={"origin": "http://127.0.0.1:5501",
            "access-control-request-method": "POST", "access-control-request-headers": "content-type"})
        self.assertEqual(response.status_code, 200)


class WpiTests(unittest.TestCase):
    def test_wpi_forecasts_use_the_bundled_monthly_data(self):
        with patch.object(price, "DB_PATH", Path("missing.db")), TestClient(price.app) as client:
            catalog = client.get("/wpi/crops")
            self.assertEqual(catalog.status_code, 200)
            crops = catalog.json()["crops"]
            self.assertEqual(len(crops), 23)
            for crop in crops:
                with self.subTest(crop=crop):
                    response = client.get("/wpi/forecast", params={"crop": crop.lower()})
                    self.assertEqual(response.status_code, 200)
                    data = response.json()
                    self.assertEqual(data["unit"], "WPI index points")
                    self.assertEqual([r["month"] for r in data["backtest"]],
                                     [f"2018-{month:02}" for month in range(1, 13)])
                    self.assertEqual([r["month"] for r in data["projection"]],
                                     [f"2019-{month:02}" for month in range(1, 13)])
                    self.assertTrue(all(r["estimate"] > 0 and "actual" not in r for r in data["projection"]))
                    mae = sum(abs(row["actual"] - row["estimate"]) for row in data["backtest"]) / 12
                    self.assertAlmostEqual(mae, data["holdout_scores"][data["method"]]["mae"], delta=.011)
            self.assertEqual(client.get("/wpi/forecast", params={"crop": "unknown"}).status_code, 404)
        with patch.object(price, "WPI_ARTIFACT", Path("missing.json")), TestClient(price.app) as client:
            self.assertEqual(client.get("/wpi/crops").status_code, 503)


class PriceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.temp.cleanup)
        cls.database = Path(cls.temp.name) / "observed.db"
        cls.count = import_prices(CSV_PATH, cls.database)
        cls.client = TestClient(price.app)

    def setUp(self):
        db_path = patch.object(price, "DB_PATH", self.database)
        db_path.start()
        self.addCleanup(db_path.stop)

    def test_market_routes_and_observed_history(self):
        cases = (("/welcome", {}, "message"), ("/models", {}, "commodities"),
                 ("/states", {"commodity": "brinjal"}, "states"),
                 ("/districts", {k: MARKET[k] for k in ("commodity", "state")}, "districts"),
                 ("/markets", {k: MARKET[k] for k in ("commodity", "state", "district")}, "markets"),
                 ("/varieties", {k: MARKET[k] for k in ("commodity", "state", "district", "market")}, "varieties"))
        for path, params, field in cases:
            with self.subTest(path=path):
                response = self.client.get(path, params=params)
                self.assertEqual(response.status_code, 200)
                self.assertTrue(response.json()[field])
        history = self.client.get("/series_by_context", params=MARKET).json()
        self.assertEqual(history["unit"], "INR/quintal")
        self.assertEqual(history["dates"][0], "2023-07-27")
        self.assertEqual(history["prices"][0], 2450)
        self.assertEqual(history["dates"], sorted(set(history["dates"])))
        cutoff = self.client.get("/series_by_context", params={**MARKET, "date": "2023-07-27"}).json()
        self.assertEqual(cutoff["dates"], [])
        self.assertEqual(self.client.get("/series_by_context", params={**MARKET, "limit": 0}).status_code, 422)
        self.assertEqual(self.client.get("/series_by_context", params={**MARKET, "date": "2023-02-31"}).status_code, 422)
        self.assertEqual(self.client.get("/predict_by_context").status_code, 405)

    def test_price_estimate_replay_and_live_freshness(self):
        with patch.object(price, "market_today", return_value=date(2026, 12, 8)):
            response = self.client.post("/predict_by_context", json=MARKET)
            self.assertEqual(response.status_code, 422)
            self.assertIn("Latest eligible quote: 2023-08-02", response.json()["detail"])
            replay = {**MARKET, "historical_replay": True}
            default = self.client.post("/predict_by_context", json=replay)
            self.assertEqual(default.status_code, 200)
            self.assertEqual(default.json()["target_date"], "2023-08-03")
            response = self.client.post("/predict_by_context", json={**replay, "date": "2023-07-28"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["mode"], "historical_replay")
            self.assertEqual(response.json()["observation_date"], "2023-07-27")
            self.assertEqual(response.json()["estimated_modal_price"], 2450)
            self.assertEqual(response.json()["unit"], "INR/quintal")
            self.assertEqual(self.client.post("/predict_by_context", json={**replay, "date": "2023-08-02"}).status_code, 422)
            self.assertEqual(self.client.post("/predict_by_context", json={**replay, "date": "2026-12-08"}).status_code, 422)
            self.assertIn("No observed", self.client.post("/predict_by_context", json={**replay, "market": "Unknown"}).json()["detail"])
        with patch.object(price, "market_today", return_value=date(2023, 7, 27)):
            response = self.client.post("/predict_by_context", json=MARKET)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["mode"], "live_next_day")
            self.assertEqual(response.json()["target_date"], "2023-07-28")
            self.assertEqual(response.json()["estimated_modal_price"], 2450)
        with patch.object(price, "market_today", return_value=date(2023, 8, 3)):
            response = self.client.post("/predict_by_context", json=MARKET)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["target_date"], "2023-08-03")
            self.assertEqual(response.json()["estimated_modal_price"], 3750)

    def test_db_update_duplicate_import_and_real_data_integrity(self):
        self.assertEqual(import_prices(CSV_PATH, self.database), self.count)
        with closing(sqlite3.connect(self.database)) as con:
            self.assertEqual(con.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            self.assertEqual(con.execute("SELECT COUNT(*), MIN(date), MAX(date) FROM observed_prices").fetchone(),
                             (self.count, "2023-07-27", "2023-08-02"))
        # Use a single actual CSV record to restore a temporarily changed quote.
        correction = Path(self.temp.name) / "correction.csv"
        with CSV_PATH.open(encoding="utf-8-sig", newline="") as source:
            reader = csv.DictReader(source)
            row = next(row for row in reader if row["Commodity"] == "Brinjal" and row["Market"] == "Damnagar")
            with correction.open("w", newline="", encoding="utf-8") as target:
                writer = csv.DictWriter(target, fieldnames=reader.fieldnames)
                writer.writeheader()
                writer.writerows([row, row])
        with closing(sqlite3.connect(self.database)) as con, con:
            con.execute("UPDATE observed_prices SET modal_price=min_price WHERE commodity='Brinjal' AND market='Damnagar' AND date='2023-07-27'")
        self.assertEqual(import_prices(correction, self.database), 1)
        observed = self.client.get("/series_by_context", params=MARKET).json()
        self.assertEqual(observed["prices"][0], 2450)
        self.assertEqual(self.client.get("/health").json()["observations"], self.count)

    def test_missing_empty_corrupt_and_missing_source(self):
        root = Path(self.temp.name)
        empty, corrupt = root / "empty.db", root / "corrupt.db"
        with closing(sqlite3.connect(empty)) as con, con:
            con.execute(SCHEMA)
        corrupt.write_text("invalid SQLite database", encoding="utf-8")
        for path in (root / "absent.db", corrupt):
            with patch.object(price, "DB_PATH", path):
                self.assertEqual(self.client.get("/health").status_code, 503)
                self.assertEqual(self.client.get("/models").status_code, 503)
                self.assertEqual(self.client.get("/welcome").status_code, 200)
        with patch.object(price, "DB_PATH", empty):
            self.assertFalse(self.client.get("/health").json()["ok"])
            self.assertEqual(self.client.get("/models").json()["commodities"], [])
        with self.assertRaises(FileNotFoundError):
            import_prices(root / "absent.csv", self.database)

    def test_price_and_weather_cors(self):
        for app, path in ((price.app, "/predict_by_context"), (weather.app, "/predict/ml")):
            with TestClient(app) as client:
                response = client.options(path, headers={"origin": "http://localhost:5501",
                    "access-control-request-method": "POST", "access-control-request-headers": "content-type"})
                self.assertEqual(response.status_code, 200)


class WeatherTests(unittest.TestCase):
    client = TestClient(weather.app)

    def test_independent_ml_and_validation(self):
        with patch("backendWeather.utils.weather_utils.requests.get") as external:
            response = self.client.post("/predict/ml", json=STATION)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["RainTomorrow"], "Yes")
            dry = {**STATION, "MinTemp": 8, "MaxTemp": 24.3, "WindGustSpeed": 24,
                   "Humidity": 29, "Pressure": 1028, "Temp": 23.6}
            self.assertEqual(self.client.post("/predict/ml", json=dry).json()["RainTomorrow"], "No")
            external.assert_not_called()
        for invalid in ({}, {**STATION, "WindGustDir": "UNKNOWN"}, {**STATION, "Humidity": 101},
                        {**STATION, "Pressure": 100}, {**STATION, "Temp": 40}):
            self.assertEqual(self.client.post("/predict/ml", json=invalid).status_code, 422)
        with patch.object(weather, "rain_model", None):
            self.assertEqual(self.client.post("/predict/ml", json=STATION).status_code, 503)
            self.assertFalse(self.client.get("/health").json()["ml_ready"])
            with patch.dict("os.environ", {"OWM_API_KEY": "test-key"}):
                with patch("backendWeather.utils.weather_utils.requests.get",
                           side_effect=[upstream(OBSERVATION), upstream(status=429)]):
                    self.assertEqual(self.client.get("/weather/current?lat=28&lon=77").status_code, 200)
        self.assertEqual(self.client.get("/docs").status_code, 200)
        self.assertEqual(self.client.get("/static/animated_weather_icon/day.svg").status_code, 200)

    @patch.dict("os.environ", {"OWM_API_KEY": "test-key"})
    @patch("backendWeather.utils.weather_utils.requests.get")
    def test_live_provider_contract_using_fixtures(self, get):
        lookup = upstream([{"lat": 28.6, "lon": 77.2, "name": "Delhi"}])
        air = upstream({"list": [{"main": {"aqi": 3}, "components": {"pm2_5": 35}}]})
        get.side_effect = [lookup, upstream(OBSERVATION), air, upstream(FORECAST),
                           lookup, upstream(OBSERVATION), upstream(status=503)]
        current = self.client.get("/weather/current", params={"city": "Delhi,IN"}).json()
        self.assertEqual(current["city"], "Delhi")
        self.assertEqual(current["current"]["wind_speed_m_s"], 3)
        self.assertEqual(current["current"]["wind_gust_m_s"], 5)
        self.assertEqual(current["current"]["wind_direction"], "E")
        self.assertEqual(current["current"]["precipitation_mm"], 6)
        self.assertEqual(current["current"]["precipitation_period_hours"], 3)
        self.assertEqual(current["current"]["rain_intensity"], "Light rain")
        self.assertEqual(current["aqi"]["index"], 3)
        self.assertTrue(current["current_datetime"]["timestamp"].endswith("+05:30"))
        forecast = self.client.get("/weather/forecast", params={"lat": 28.6, "lon": 77.2}).json()
        self.assertEqual(forecast["interval_hours"], 3)
        self.assertEqual(forecast["forecast"][0]["humidity"], 83)
        self.assertEqual(forecast["forecast"][0]["precipitation_mm_3h"], 3)
        self.assertIsNone(self.client.post("/predict", json={"city": "Delhi"}).json()["aqi"])
        self.assertEqual(get.call_args_list[1].kwargs["params"]["units"], "metric")
        self.assertEqual(self.client.get("/weather/forecast?lat=28").status_code, 422)
        self.assertEqual(self.client.get("/weather/current?city=%20").status_code, 422)
        self.assertEqual(self.client.get("/weather/current?lat=101&lon=77").status_code, 422)

    def test_provider_failures(self):
        with patch.dict("os.environ", {"OWM_API_KEY": ""}):
            self.assertEqual(self.client.get("/weather/current?city=Delhi").status_code, 503)
        scenarios = ((upstream(status=401), None, 503), (upstream(status=429), None, 429),
                     (upstream([]), None, 404), (None, requests.Timeout, 504),
                     (None, requests.ConnectionError, 502), (upstream({"unexpected": True}), None, 502))
        with patch.dict("os.environ", {"OWM_API_KEY": "test-key"}):
            for result, error, expected in scenarios:
                with self.subTest(expected=expected):
                    with patch("backendWeather.utils.weather_utils.requests.get", return_value=result, side_effect=error):
                        response = self.client.get("/weather/current?city=Delhi")
                        self.assertEqual(response.status_code, expected)
                        self.assertNotIn("test-key", response.text)


if __name__ == "__main__":
    unittest.main()
