import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env.local")


def openweather_api_key():
    return os.getenv("OWM_API_KEY", "").strip()
