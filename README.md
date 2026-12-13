# FutureCrop AI

FutureCrop provides crop recommendations, monthly wholesale price index (WPI) projections, one-day mandi market price estimates, and live weather intelligence paired with a standalone next-day rain estimate. OpenWeather supplies current city conditions, air quality, and three-hour forecasts.

## Interface & Pages

- **Home (`index.html`)**: Responsive landing page with a floating glass navigation bar (collapsing into a hamburger drawer at `<= 995px` width), animated hero and feature sections, Firebase Authentication, and a **Manage Your Profile** dialog triggered from the navbar profile button (supports editing display name, role, farm/city, password reset for email accounts, and uploading/cropping a custom profile photo).
- **Price Prediction (`PricePredictionPage/price_index.html`)**:
  - **Mandi Market Prices**: Cascading Crop, State, District, Market, and Variety filters, one-click **Sample** loader, **Replay a past estimate** toggle, interactive Chart.js history with next-day estimate projection, crop information card with matched commodity photos and growing conditions, and CSV export.
  - **Monthly Wholesale Price Index (WPI)**: 23-crop selector with 2018 backtest vs. 2019 projection views, model vs. last-value baseline MAE summary cards, dark-themed Chart.js comparison, sticky-header table, and CSV export.
  - Includes `All Panels`, `Mandi Market Prices`, and `Monthly WPI Index` view tabs plus a `<= 995px` responsive sidebar drawer.
- **Crop Recommendation (`CropRecommendationPage/crop_index.html`)**: Compact NPK and climate inputs with quick sample presets (`Rice`, `Chickpea`, `Cotton`), top crop photo and confidence bar, ranked alternative crops, soil/climate diagnostics, crop profile requirements, and JSON report export.
- **Weather Intelligence (`WeatherPredictionPage/weather_index.html`)**: City search with quick Indian city chips, dynamic climate background video switching based on current weather or ML rain state, 3-hour forecast cards and temperature trend chart, and **Rain Tomorrow · ML Estimate** with **Rainy** / **Dry** sample presets.

## Run locally

Use Python 3.13. Run these commands from the repository root in PowerShell. Create a fresh environment if your existing virtual environment was copied from another installation.

```powershell
python -m venv .venv-futurecrop
.\.venv-futurecrop\Scripts\python.exe -m pip install -r requirements.txt
.\.venv-futurecrop\Scripts\python.exe -m backendPrice.load_to_db
```

Open four terminals at the repository root and run one command in each.

```powershell
.\.venv-futurecrop\Scripts\python.exe -m uvicorn backendCrop.app:app --host 127.0.0.1 --port 8000
.\.venv-futurecrop\Scripts\python.exe -m uvicorn backendPrice.app:app --host 127.0.0.1 --port 8010
.\.venv-futurecrop\Scripts\python.exe -m uvicorn backendWeather.main:app --host 127.0.0.1 --port 5000
.\.venv-futurecrop\Scripts\python.exe serve_frontend.py --port 5501
```

Open [FutureCrop](http://127.0.0.1:5501/). The landing page uses Firebase Authentication (`auth/firebase.js`). Verify that Email/Password and Google sign-in are enabled as needed and that the frontend hostname is among the Firebase authorized domains. Custom profile photos and role/location preferences are stored locally in the browser per user (`localStorage`), while display name updates sync with Firebase Auth. Feature pages and prediction APIs are public.

| Feature | Swagger UI | Primary routes |
| --- | --- | --- |
| Crop recommendation | [8000](http://127.0.0.1:8000/docs) | `POST /predict` |
| Market prices | [8010](http://127.0.0.1:8010/docs) | `GET /series_by_context`, `POST /predict_by_context`, `GET /wpi/forecast?crop=Wheat` |
| Weather | [5000](http://127.0.0.1:5000/docs) | `POST /predict/ml`, `GET /weather/current`, `GET /weather/forecast` |

## Data and configuration

- Crop and standalone rain model artifacts are included. Rebuild them with `python -m backendCrop.train` and `python -m backendWeather.train_rain`. Use only model files from trusted sources.
- The market database imports the supplied seven-day July–August 2023 dataset. Select **Replay a past estimate** to see the last observed price carried forward one calendar day, with the observation and target dates shown separately. The current mode needs a quote from today or yesterday for the selected market. `PRICE_DB_PATH` selects the observed database and `CROP_CSV` selects the import source. Prices use ₹/quintal.
- The **Monthly Wholesale Price Index** panel uses 23 series from the supplied `Crop_Prediction-master` folder (April 2012–December 2018). It shows the 2018 backtest with actuals and the 2019 projection from the final observation, in index points. Rebuild the bundled artifact with `python -m backendPrice.seasonal_wpi "path\to\Crop_Prediction-master"` using the folder containing `static`. The running app reads the bundled artifact from the FutureCrop folder.
- For city weather, copy `backendWeather/.env.example` to `backendWeather/.env.local` and set `OWM_API_KEY` before starting the weather service. The manual rain estimate works independently. OpenWeather forecast cards use the provider's three-hour intervals.
- For static deployment, serve the frontend paths and assets only (`serve_frontend.py` is for local development and sends `Cache-Control: no-store, must-revalidate` headers). Set `window.FUTURECROP_API` with the public service URLs before `api-config.js` loads. The hosted crop and price defaults are inherited from the project. Configure a hosted weather URL or route `/weather-api` to the weather service. Set `FUTURECROP_CORS_ORIGINS` on each service to the comma-separated frontend origins.
- The checked-in legacy price database and model files document the previous implementation. The live price service reads the observed database produced by the importer.

## Verification

```powershell
.\.venv-futurecrop\Scripts\python.exe -m unittest discover -s tests -v
.\.venv-futurecrop\Scripts\python.exe -m backendPrice.train_contextual --actual-vs-predicted price_comparison.csv
```

See [AUDIT_REPORT.md](AUDIT_REPORT.md) for the dataset review, metrics, repairs, and remaining limitations.
