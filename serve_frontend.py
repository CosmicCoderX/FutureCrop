"""Serve the static FutureCrop frontend locally without exposing backend files."""
import argparse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent
ROOT_FILES = {"index.html", "style.css", "script.js", "api-config.js", "crops.json"}
FRONTEND_PATHS = {"auth", "images", "videos", "CropRecommendationPage",
                  "PricePredictionPage", "WeatherPredictionPage"}


class FrontendHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def send_head(self):
        path = unquote(urlsplit(self.path).path).strip("/")
        parts = path.split("/")
        if not path:
            self.path = "/index.html"
        elif (any(part.startswith(".") or "\\" in part for part in parts)
              or not (path in ROOT_FILES or parts[0] in FRONTEND_PATHS)):
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)
        return None


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default=5501, type=int)
    args = parser.parse_args()
    with ThreadingHTTPServer(("127.0.0.1", args.port), FrontendHandler) as server:
        print(f"FutureCrop frontend: http://127.0.0.1:{args.port}", flush=True)
        server.serve_forever()
