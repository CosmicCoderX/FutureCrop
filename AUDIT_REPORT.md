# FutureCrop technical audit

**8 December 2026 · Windows · Python 3.13.1**

## Overall health

| Area | Status | Verification |
| --- | --- | --- |
| Crop recommendation | **FIXED** | Saved pipeline loaded and returned the expected top crop for rice, chickpea and grapes. |
| Market data and SQLite | **FIXED** | Imported 23,065 observed quotes. Verified selection filters, history, duplicate imports, record updates and integrity. |
| Crop price forecasts | **FIXED** for one-day historical replay | The API serves the measured last-observation baseline. A current estimate needs a quote from today or yesterday. The bundled seven-day snapshot ends in August 2023. |
| Standalone weather ML | **FIXED** | The next-day rain classifier runs with manually entered measurements and no external request. |
| Five-hour temperature and humidity ML | **FAIL** | Both legacy estimators execute numerically. The supplied weather CSV has zero timestamps, so the five-hour predictions cannot be reproduced or validated. The app uses the separately sourced OpenWeather forecast for temperature and humidity. |
| OpenWeather API contract | **PASS** | Fixture tests cover geocoding, current weather, forecast, AQI, response parsing and common upstream failures. |
| Live OpenWeather | **FAIL** | The live Delhi request returned HTTP 502 because the runtime could not connect to OpenWeather. The configured key's validity is **NOT TESTED**. |
| FastAPI and local static HTTP | **PASS** | Three fresh Uvicorn servers and the frontend responded in a loopback smoke run. The follow-up suite passed all 12 regression tests. Every service served Swagger UI HTML and OpenAPI JSON. |
| Browser interactions and real Firebase | **NOT TESTED** | The in-app browser timed out connecting to the local frontend. Native browser automation then stopped when it could not identify the current Chrome URL. Live sign-in, password reset email delivery, full navigation and forms, mobile rendering, chart interaction, downloads, and browser console behavior are unverified. |

## Model evidence

### Monthly wholesale index forecast

The price dashboard now includes 23 monthly WPI series from the supplied ApnaAnaaj `Crop_Prediction-master` folder. It offers a 2018 backtest and a January–December 2019 projection anchored to December 2018. Values are in index points. These series contain no mandi quotes or current observations.

The build compared last-value, seasonal-naive, decision-tree and seasonal ridge estimates. Two earlier 12-month windows selected a method for each crop. The final 12 months were held back until scoring. In the 2018 holdout, Wheat's selected ridge model scored 2.95 WPI points MAE against 6.20 for last-value. Across all 23 crops, selected methods averaged 12.26 points MAE versus 9.83 for last-value alone. The dashboard displays both methods' errors and the baseline values alongside the estimates.

The API serves the bundled `backendPrice/models/seasonal_wpi.json` independently of the mandi database. Source attribution and the rebuild command are documented in the README.

### Crop recommendation

- **Dataset.** `backendCrop/Crop_recommendation.csv`, 2,200 rows and 22 labels. The two attached CSVs matched the corresponding repository datasets on a full text comparison. The matching local downloads also matched byte for byte.
- **Legacy artifact.** `model.pkl` is a seven-feature Random Forest classifier, and `scaler.pkl` is a seven-column StandardScaler. Their original training procedure is unavailable. The files were preserved.
- **Retrained.** `crop_pipeline.joblib` holds the fitted scaler and Random Forest in one pipeline. Ordered features are N, P, K, temperature, humidity, pH, rainfall. K validation accepts 205, which occurs in the data. The prediction service does not need the training CSV at runtime.
- **Evaluation.** A stratified 1,760/440 split produced **99.55% accuracy**, **0.9955 macro F1**, and **100% top-three accuracy**. These metrics describe the supplied dataset and split. Farm or geographic generalization was **NOT TESTED**.
- **Validation.** Tested typical rice and chickpea samples, high-potassium grapes, missing values, nonnumeric and nonfinite values, pH and humidity bounds, and missing artifact and dataset conditions. The frontend shows model scores and model-ranked crops. Generic soil notes are separate from the prediction.

### Crop price

- **Dataset.** `backendPrice/models/Price_Agriculture_commodities_Week.csv`, 23,093 source quotes from July 27 to August 2, 2023. Cleaning produced 23,065 context/date records across 234 commodities, 27 states, 403 districts and 1,289 market names. The full key includes commodity, state, district, market, variety, grade and date. After cleaning, 5,772 of 12,264 context series have a single date, and just one has all seven.
- **Other supplied local material.** The downloaded `Crop_Prediction-master` folder contains 23 commodity CSVs with monthly Wholesale Price Index and rainfall data. Inspected samples covered April 2012–December 2018 and used the columns Month, Year, Rainfall and WPI. They lack comparable mandi modal prices, market and variety context. Older AgriSense archives did not contain a richer observed market history. No external training data was downloaded.
- **Legacy artifact.** All 15 `model_*.joblib` files loaded as Gradient Boosting regressors. Their target metadata says `modal_price`. The expected features were lag 1, lag 7, rolling mean 7, day of week, month and year. The old endpoint supplied six raw prices instead. The embedded group key is commodity. The original training dataset and split could not be established independently, and the legacy model files were retained.
- **Units.** The API presents the source modal prices as INR/quintal under the project's mandi-price convention. The CSV contains no explicit unit field, so confirm this convention on any replacement import. The official catalog identifies the matching fields as daily wholesale minimum, maximum and modal prices. [Government Open Data catalog](https://data.gov.in/catalog/current-daily-price-various-commodities-various-markets-mandi)
- **Retrained for evaluation.** Fit Gradient Boosting, Random Forest and XGBoost on observed records. The candidates use the last observed price, a shifted rolling average and variability, prior count, date gap and weekday. Prices are partitioned by the full context. Training used target dates before August 1. Testing used August 1–2, with outcomes excluded from the feature row and prior actuals available for each rolling one-day prediction. There were 2,354 training examples and 3,063 test examples, of which 2,930 came from August 1. The short interval cannot validate seasonality or performance in December 2026.
- **Serving decision.** The forecast endpoint carries the previous day's observed median modal price forward by one calendar day. Replay identifies the source and target dates, and a current estimate requires a quote from today or yesterday in India market time. The API rejects explicit target dates without a quote on the preceding day. The price dashboard keeps the estimate separate from the observed series and can export the observed records. Same-name markets across districts require a district.

The served baseline scored ₹213.53/quintal MAE and ₹578.88/quintal RMSE on 3,065 held-out market/variety days. With varieties combined, it scored ₹222.26/quintal MAE and ₹602.78/quintal RMSE on 2,997 held-out market days. The holdout consists of August 1–2, 2023 at each aggregation level.

| One-day test method | MAE (₹/quintal) | RMSE (₹/quintal) | R² |
| --- | ---: | ---: | ---: |
| Last observation baseline | 215.73 | 587.93 | 0.9860 |
| Gradient Boosting | 319.43 | 1,569.26 | 0.9006 |
| Random Forest | 266.80 | 638.65 | 0.9835 |
| XGBoost | 288.11 | 793.08 | 0.9746 |

Actual versus predicted examples from the holdout, in ₹/quintal.

| Date and selected context | Actual | Last observation | Gradient Boosting | Random Forest | XGBoost |
| --- | ---: | ---: | ---: | ---: | ---: |
| Aug 1 · Pointed gourd · Jafarganj, Uttar Pradesh | 3,600.00 | 3,600.00 | 3,517.37 | 3,514.89 | 3,545.23 |
| Aug 1 · Tomato, Local · Pune(Khadiki), Maharashtra | 6,000.00 | 5,000.00 | 4,494.21 | 4,732.66 | 4,592.39 |
| Aug 2 · Wood · Misrikh, Uttar Pradesh | 380.00 | 350.00 | 360.48 | 338.42 | 344.91 |

Reproduce the full holdout comparison with `python -m backendPrice.train_contextual --actual-vs-predicted price_comparison.csv`.

### Weather ML and OpenWeather

- **Dataset.** `backendWeather/weather.csv` has 366 rows and the target `RainTomorrow`. After duplicates and two rows with observed temperature outside the recorded daily min–max range were removed, 361 rows remained. Inputs are daily minimum and maximum temperatures, gust direction, maximum gust speed, humidity, pressure and observed temperature. Gust input uses km/h as the station-style data convention. The CSV does not identify the observation place, timestamps or measurement provenance.
- **Legacy artifacts.** The original seven-feature rain artifact loaded as an XGBoost classifier. Both 18-feature regressors returned five outputs with their scaler. The legacy serving code repeated a single temperature, humidity and pressure observation six times as synthetic lags. No supplied table supports evaluation of the five-hour models or their historical training procedure.
- **Retrained.** `rain_pipeline.joblib` contains a balanced logistic regression classifier with fitted numeric scaling and one-hot wind direction. A 270/91 stratified split gave **72.53% accuracy**, **75.96% balanced accuracy**, **0.510 rain-class F1**, and **13/16 rain recall**. The confusion matrix counted 53 true dry, 22 false rain, 3 missed rain and 13 true rain. An always-dry classifier achieved 82.42% raw accuracy and caught zero rain. Time- and location-held-out accuracy are **NOT TESTED**.
- **Integration.** OpenWeather requests use the server-side `OWM_API_KEY`. Current conditions return temperature, humidity, pressure, conditions, wind, rainfall amount and accumulation period when present, and optional AQI. The UI converts m/s to km/h. The forecast uses real provider timestamps and a three-hour interval. Those values are surfaced independently of the station rain estimate. [OpenWeather current weather](https://openweathermap.org/api/current) · [OpenWeather forecast](https://openweathermap.org/api/forecast5)
- **Errors.** Tested an absent key, rejected key, unknown city, rate limit, timeout, unreachable provider and malformed data against fixtures. Provider failure left the ML endpoint working. Missing rain artifacts left the provider route operational in fixture tests. The original key was present in Git history. The current checkout uses a private local config file, and a replacement key is needed for rotation.

## Backend, database and frontend verification

| Test area | Status | Observation |
| --- | --- | --- |
| FastAPI request paths and methods | **PASS** | Covered the crop root, prediction, health and docs. Covered price health, welcome, catalog, state, district, market, variety, series, forecast replay, and fresh and stale quotes. Covered weather health, station ML, legacy city alias, current conditions, forecast and static icon. Verified wrong methods, validation and cross-origin preflight. |
| Loopback timings | **PASS** | Smoke requests to health and documentation returned in about 4–194 ms across the services. This range includes local startup effects and represents a smoke test. |
| SQLite reads, writes and updates | **PASS** | Verified initial import, uniqueness on re-import, update from an actual source row, date cutoff, integrity check and behavior with missing, corrupt and empty databases. Endpoint reads are read-only. |
| Synthetic market data | **FIXED** | The restored legacy database held 71,169 rows, including 48,076 marked synthetic. The live app uses the separate observed database. The legacy simulator remains historical source code and was not run. |
| Frontend server and assets | **PASS** | Seven HTML pages plus referenced local scripts, styles, images and the hero video returned HTTP 200 in the regression test. Backend files, private configuration, Git internals and directory listings returned 404. JavaScript syntax checks passed. |
| Frontend route wiring | **FIXED** | Local configuration points to the three service ports. Crop validation and export use actual model output. Market selectors, export and chart use actual records. Weather separates the two sources and displays backend errors independently. Firebase password reset now calls the SDK, and auth loading no longer references a missing video. |
| Deployment and device verification | **NOT TESTED** | The inherited hosted crop/price origins and production reverse proxy were not deployed or changed externally. Third-party CDN loading, real Firebase auth and a complete browser journey remain unverified. The landing page uses Firebase login and individual tools/APIs are public. Role authorization was never implemented in the inspected app. Footer placeholder destinations are still unspecified. |

## Changes and files

| Area | Created or modified |
| --- | --- |
| Project setup | `.gitignore`, `requirements.txt`, `serve_frontend.py`, `api-config.js`, `README.md`, `AUDIT_REPORT.md`, service-level requirements, crop and price runtime pins |
| Crop | `backendCrop/app.py`, `backendCrop/train.py`, `backendCrop/crop_pipeline.joblib`, crop dashboard HTML and JavaScript |
| Price | `backendPrice/app.py`, `backendPrice/load_to_db.py`, `backendPrice/train_contextual.py`, generated local `backendPrice/data/prices_verified.db`, price dashboard HTML and JavaScript |
| Weather | `backendWeather/main.py`, `backendWeather/config/settings.py`, `backendWeather/utils/weather_utils.py`, `backendWeather/train_rain.py`, `backendWeather/models/rain_pipeline.joblib`, `.env` and `.env.example` under the weather service, weather dashboard HTML, CSS and JavaScript |
| Landing and auth | `index.html`, `script.js`, `auth/firebase.js`, `auth/auth.js`, `auth/loginScript.js`, `auth/login.html`, `auth/signup.html`, `auth/style.css` |
| Tests | `tests/test_futurecrop.py`, `tests/test_frontend_http.py` |

The missing legacy crop model, two weather regressors, legacy price database, eight crop images, 11 weather backgrounds and hero video were restored byte for byte from the repository. No tracked files were deleted. The pre-existing local README copy and editor configuration were preserved. Template marketing claims and placeholder testimonials were removed from the landing page. The existing dark theme and three-service architecture were retained.

## Exact local commands

From the repository root in PowerShell with Python 3.13.

```powershell
python -m venv .venv-futurecrop
.\.venv-futurecrop\Scripts\python.exe -m pip install -r requirements.txt
.\.venv-futurecrop\Scripts\python.exe -m backendPrice.load_to_db
```

Run each command in a separate terminal at the repository root.

```powershell
.\.venv-futurecrop\Scripts\python.exe -m uvicorn backendCrop.app:app --host 127.0.0.1 --port 8000
.\.venv-futurecrop\Scripts\python.exe -m uvicorn backendPrice.app:app --host 127.0.0.1 --port 8010
.\.venv-futurecrop\Scripts\python.exe -m uvicorn backendWeather.main:app --host 127.0.0.1 --port 5000
.\.venv-futurecrop\Scripts\python.exe serve_frontend.py --port 5501
```

Open [the frontend](http://127.0.0.1:5501/). Set `OWM_API_KEY` in the backend environment or the ignored `backendWeather/.env.local` before weather startup. Run the regression suite with `.\.venv-futurecrop\Scripts\python.exe -m unittest discover -s tests -v`.
