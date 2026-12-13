import threading
import unittest
from html.parser import HTMLParser
from http.server import ThreadingHTTPServer
from urllib.parse import urljoin, urlsplit

import httpx

from serve_frontend import FrontendHandler


class LocalAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = set()

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if name in ("href", "src") and value and not value.startswith("#"):
                target = urlsplit(value)
                if not target.scheme and not target.netloc:
                    self.paths.add(value)


class FrontendHTTPTests(unittest.TestCase):
    def test_pages_and_local_assets_over_http(self):
        with ThreadingHTTPServer(("127.0.0.1", 0), FrontendHandler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with httpx.Client(base_url=f"http://127.0.0.1:{server.server_port}", trust_env=False) as browser:
                    for page in ("/", "/auth/", "/auth/login.html", "/auth/signup.html",
                                 "/CropRecommendationPage/crop_index.html",
                                 "/PricePredictionPage/price_index.html",
                                 "/WeatherPredictionPage/weather_index.html"):
                        with self.subTest(page=page):
                            response = browser.get(page)
                            self.assertEqual(response.status_code, 200)
                            assets = LocalAssets()
                            assets.feed(response.text)
                            for path in sorted(assets.paths):
                                target = urljoin(page, path)
                                self.assertEqual(browser.head(target).status_code, 200, target)
                    for path in ("/backendWeather/.env.local", "/backendPrice/data/prices.db",
                                 "/.git/config", "/images/"):
                        self.assertEqual(browser.get(path).status_code, 404)
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    unittest.main()
