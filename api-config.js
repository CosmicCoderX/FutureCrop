// Set window.FUTURECROP_API before loading this script to override any service origin.
const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
window.FutureCropAPI = Object.freeze({
  crop: isLocal ? "http://127.0.0.1:8000" : "https://futurecrop-crop.onrender.com",
  price: isLocal ? "http://127.0.0.1:8010" : "https://futurecrop.onrender.com",
  weather: isLocal ? "http://127.0.0.1:5000" : new URL("/weather-api", location.origin).href,
  ...window.FUTURECROP_API
});

async function futureCropJson(url, options) {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.detail;
    throw new Error(Array.isArray(detail)
      ? detail.map(error => `${error.loc.at(-1)}: ${error.msg}`).join("; ")
      : detail || `Request failed (HTTP ${response.status}).`);
  }
  if (body === null) throw new Error("The server returned an unreadable response.");
  return body;
}
