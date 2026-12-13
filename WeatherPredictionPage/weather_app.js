// API Configuration
const API_BASE = window.FutureCropAPI.weather.replace(/\/$/, "");

// DOM Elements
const cityInput = document.getElementById("cityInput");
const searchBtn = document.getElementById("searchBtn");
const bgVideo = document.getElementById("bgVideo");
const mainIcon = document.getElementById("mainIcon");
const weatherIconEmoji = document.getElementById("weatherIconEmoji");

const cityName = document.getElementById("cityName");
const countryName = document.getElementById("countryName");
const localTime = document.getElementById("localTime");
const mainTemp = document.getElementById("mainTemp");
const description = document.getElementById("description");

const humidity = document.getElementById("humidity");
const pressure = document.getElementById("pressure");
const wind = document.getElementById("wind");
const feelsLike = document.getElementById("feelsLike");
const rainIntensity = document.getElementById("rainIntensity");
const rainAmountEl = document.getElementById("rainAmount");
const aqiValue = document.getElementById("aqiValue");

const sunriseEl = document.getElementById("sunrise");
const sunsetEl = document.getElementById("sunset");
const forecastCards = document.getElementById("forecastCards");
const tempChartEmpty = document.getElementById("tempChartEmpty");

const apiStatus = document.getElementById("apiStatus");
const apiStatusDot = document.getElementById("apiStatusDot");
const currentStatus = document.getElementById("currentStatus");
const forecastStatus = document.getElementById("forecastStatus");
const rainForm = document.getElementById("rainForm");
const rainSubmit = document.getElementById("rainSubmit");
const rainTomorrow = document.getElementById("rainTomorrow");
const rainTomorrowSummary = document.getElementById("rainTomorrowSummary");
const rainSummaryBadge = document.getElementById("rainSummaryBadge");
const rainMeta = document.getElementById("rainMeta");
const rainSourceBadge = document.getElementById("rainSourceBadge");

let tempChart;
let searchRevision = 0;
let rainRevision = 0;
let currentVideoUrl = "";

const rainPresets = {
  rainy: { MinTemp: 13.7, MaxTemp: 23.4, Temp: 20.2, Humidity: 69, Pressure: 1007.2, WindGustSpeed: 85, WindGustDir: "NW" },
  dry: { MinTemp: 8.0, MaxTemp: 24.3, Temp: 23.6, Humidity: 29, Pressure: 1028.0, WindGustSpeed: 24, WindGustDir: "NW" }
};

// ==================== Animated Background Canvas ====================
const canvas = document.getElementById("bgCanvas");
const ctx = canvas.getContext("2d");

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

resizeCanvas();
window.addEventListener("resize", resizeCanvas);

const particles = [];
const particleCount = 65;

class Particle {
  constructor() {
    this.x = Math.random() * canvas.width;
    this.y = Math.random() * canvas.height;
    this.size = Math.random() * 2 + 0.5;
    this.speedX = Math.random() * 0.45 - 0.225;
    this.speedY = Math.random() * 0.45 - 0.225;
    this.opacity = Math.random() * 0.4 + 0.14;
  }

  update() {
    this.x += this.speedX;
    this.y += this.speedY;
    if (this.x > canvas.width) this.x = 0;
    if (this.x < 0) this.x = canvas.width;
    if (this.y > canvas.height) this.y = 0;
    if (this.y < 0) this.y = canvas.height;
  }

  draw() {
    ctx.fillStyle = `rgba(55, 212, 132, ${this.opacity})`;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

for (let i = 0; i < particleCount; i++) particles.push(new Particle());

function animateParticles() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  particles.forEach(p => {
    p.update();
    p.draw();
  });

  for (let i = 0; i < particles.length; i++) {
    for (let j = i + 1; j < particles.length; j++) {
      const dx = particles[i].x - particles[j].x;
      const dy = particles[i].y - particles[j].y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 140) {
        ctx.strokeStyle = `rgba(55, 212, 132, ${0.12 * (1 - dist / 140)})`;
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(particles[i].x, particles[i].y);
        ctx.lineTo(particles[j].x, particles[j].y);
        ctx.stroke();
      }
    }
  }
  requestAnimationFrame(animateParticles);
}

animateParticles();

// ==================== Weather Icons Mapping ====================
const weatherIcons = {
  "clear sky": "☀️",
  "few clouds": "🌤️",
  "scattered clouds": "⛅",
  "broken clouds": "☁️",
  "overcast clouds": "☁️",
  "shower rain": "🌧️",
  "rain": "🌧️",
  "light rain": "🌦️",
  "moderate rain": "🌧️",
  "heavy rain": "⛈️",
  "thunderstorm": "⛈️",
  "snow": "❄️",
  "light snow": "🌨️",
  "mist": "🌫️",
  "fog": "🌫️",
  "haze": "🌫️",
  "smoke": "💨",
  "dust": "🌪️",
  "sand": "🌪️"
};

function getWeatherIcon(desc) {
  if (!desc) return "🌈";
  const text = desc.toLowerCase();
  for (const key of Object.keys(weatherIcons)) {
    if (text.includes(key)) return weatherIcons[key];
  }
  return "🌈";
}

function makeAbsoluteURL(path) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return path.startsWith("/") ? API_BASE + path : `${API_BASE}/${path}`;
}

function setBanner(el, message, isError = false) {
  el.textContent = message;
  el.classList.toggle("is-error", isError && Boolean(message));
}

function setRainDisplay(text, badgeText, state = "") {
  rainTomorrow.textContent = text;
  rainTomorrow.className = `rain-result${state ? ` ${state}` : ""}`;
  rainTomorrowSummary.textContent = text || "Search a city or submit readings";
  rainSummaryBadge.textContent = badgeText;
  rainSummaryBadge.className = `rain-summary-badge${state ? ` ${state}` : ""}`;
}

function setBackgroundVideo(path) {
  if (!path) return;
  const videoURL = makeAbsoluteURL(path);
  if (videoURL === currentVideoUrl && bgVideo.classList.contains("visible")) return;
  currentVideoUrl = videoURL;
  bgVideo.style.display = "block";
  bgVideo.classList.remove("visible");
  bgVideo.onerror = () => {
    bgVideo.classList.remove("visible");
    bgVideo.style.display = "none";
  };
  bgVideo.onloadeddata = () => {
    bgVideo.style.display = "block";
    bgVideo.classList.add("visible");
    bgVideo.play().catch(() => {});
  };
  bgVideo.src = videoURL;
}

// ==================== Health Check ====================
async function checkWeatherHealth() {
  try {
    const health = await futureCropJson(`${API_BASE}/health`);
    apiStatusDot.classList.remove("offline");
    apiStatusDot.classList.add("online");
    apiStatus.textContent = health.ml_ready ? "API: Online · ML Ready" : "API: Online";
    if (!currentVideoUrl) setBackgroundVideo("/static/backgrounds/bg_clear.mp4");
  } catch {
    apiStatusDot.classList.remove("online");
    apiStatusDot.classList.add("offline");
    apiStatus.textContent = "API: Offline";
  }
}

// ==================== Render Current & Forecast ====================
function updateCurrent(data) {
  const current = data.current || {};
  cityName.textContent = data.city || "—";
  countryName.lastElementChild.textContent = data.country || (data.city ? "Location" : "Search a city for live conditions");
  localTime.textContent = data.current_datetime
    ? `${data.current_datetime.day} · ${data.current_datetime.time}`
    : "—";
  mainTemp.textContent = current.Temp == null ? "—°C" : `${Math.round(current.Temp)}°C`;
  description.textContent = current.description || "—";
  humidity.textContent = current.Humidity == null ? "—%" : `${current.Humidity}%`;
  pressure.textContent = current.Pressure == null ? "— hPa" : `${current.Pressure} hPa`;
  wind.textContent = current.wind_speed_m_s == null ? "— km/h" : `${(current.wind_speed_m_s * 3.6).toFixed(1)} km/h`;
  if (feelsLike) {
    feelsLike.textContent = current.feels_like == null ? "—°C" : `${Math.round(current.feels_like)}°C`;
  }
  rainIntensity.textContent = current.rain_intensity || (current.Temp == null ? "—" : "Unavailable");
  if (rainAmountEl) {
    rainAmountEl.textContent = current.precipitation_mm == null
      ? ""
      : `${current.precipitation_mm} mm in ${current.precipitation_period_hours} h`;
  }
  sunriseEl.textContent = current.sunrise || "—";
  sunsetEl.textContent = current.sunset || "—";
  aqiValue.textContent = data.aqi ? `${data.aqi.index} (${data.aqi.status})` : "—";

  weatherIconEmoji.textContent = getWeatherIcon(current.description);
  weatherIconEmoji.style.display = "block";
  mainIcon.style.display = "none";
  if (data.animated_icon) {
    mainIcon.onload = () => {
      mainIcon.style.display = "block";
      weatherIconEmoji.style.display = "none";
    };
    mainIcon.src = makeAbsoluteURL(data.animated_icon);
  } else {
    mainIcon.onload = null;
    mainIcon.removeAttribute("src");
  }

  if (data.background_video) {
    setBackgroundVideo(data.background_video);
  }
}

function updateForecast(forecast, emptyMessage = "Search a city on the left to load upcoming 3-hour weather intervals.") {
  if (!forecast.length) {
    const empty = document.createElement("div");
    empty.className = "forecast-empty";
    empty.textContent = emptyMessage;
    forecastCards.replaceChildren(empty);
  } else {
    forecastCards.replaceChildren(...forecast.map(item => {
      const card = document.createElement("div");
      card.className = "forecast-card";

      const hour = document.createElement("div");
      hour.className = "forecast-hour";
      hour.textContent = `${item.date} · ${item.hour}`;

      const emoji = document.createElement("div");
      emoji.className = "forecast-emoji";
      emoji.textContent = getWeatherIcon(item.description);

      const temp = document.createElement("div");
      temp.className = "forecast-temp";
      temp.textContent = `${Math.round(item.temperature)}°C`;

      const hum = document.createElement("div");
      hum.className = "forecast-humidity";
      hum.textContent = item.precipitation_mm_3h
        ? `${item.humidity}% · ${item.precipitation_mm_3h} mm`
        : `${item.humidity}% humidity`;

      const cond = document.createElement("div");
      cond.className = "forecast-condition";
      cond.textContent = item.description;

      card.append(hour, emoji, temp, hum, cond);
      return card;
    }));
  }

  tempChart?.destroy();
  tempChart = undefined;
  tempChartEmpty?.classList.toggle("hide", Boolean(forecast.length));
  if (!forecast.length || typeof Chart === "undefined") return;

  const chartCanvas = document.getElementById("tempChart");
  const chartCtx = chartCanvas.getContext("2d");
  const gradient = chartCtx.createLinearGradient(0, 0, 0, 240);
  gradient.addColorStop(0, "rgba(55, 212, 132, 0.28)");
  gradient.addColorStop(1, "rgba(55, 212, 132, 0.0)");

  tempChart = new Chart(chartCanvas, {
    type: "line",
    data: {
      labels: forecast.map(item => item.hour),
      datasets: [{
        label: "Temperature (°C)",
        data: forecast.map(item => item.temperature),
        borderColor: "#37d484",
        backgroundColor: gradient,
        fill: true,
        tension: 0.35,
        borderWidth: 2.5,
        pointRadius: 4,
        pointHoverRadius: 6,
        pointBackgroundColor: "#37d484",
        pointBorderColor: "#070908",
        pointBorderWidth: 1.5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { ticks: { color: "#93a19d" }, grid: { color: "rgba(255,255,255,0.05)" } },
        y: { ticks: { color: "#93a19d", callback: value => `${value}°C` }, grid: { color: "rgba(255,255,255,0.06)" } }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "rgba(13, 17, 15, 0.95)",
          titleColor: "#ecf3ef",
          bodyColor: "#cbd6d1",
          borderColor: "rgba(255,255,255,0.14)",
          borderWidth: 1,
          padding: 10
        }
      }
    }
  });
}

// ==================== Rain Tomorrow ML Automation ====================
function round1(value) {
  return Math.round(value * 10) / 10;
}

function buildStationPayload(current, forecast = []) {
  const temp = Number(current.Temp);
  const forecastTemps = forecast
    .map(item => Number(item.temperature))
    .filter(value => Number.isFinite(value));
  const minCandidate = current.MinTemp != null ? Number(current.MinTemp) : temp;
  const maxCandidate = current.MaxTemp != null ? Number(current.MaxTemp) : temp;
  const minTemp = round1(Math.min(temp, minCandidate, ...forecastTemps));
  const maxTemp = round1(Math.max(temp, maxCandidate, ...forecastTemps));
  const gustMs = current.wind_gust_m_s ?? current.wind_speed_m_s ?? 0;
  const gustKmh = Math.min(250, Math.max(0, round1(Number(gustMs) * 3.6)));

  return {
    MinTemp: minTemp,
    MaxTemp: maxTemp,
    Temp: round1(temp),
    Humidity: Math.min(100, Math.max(0, round1(Number(current.Humidity)))),
    Pressure: Math.min(1100, Math.max(800, round1(Number(current.Pressure)))),
    WindGustSpeed: gustKmh,
    WindGustDir: current.wind_direction || "N"
  };
}

function populateRainForm(payload) {
  for (const [key, value] of Object.entries(payload)) {
    const control = rainForm.elements.namedItem(key);
    if (control) control.value = String(value);
  }
}

async function estimateRainTomorrow(payload, { auto = false, city = "" } = {}) {
  const revision = ++rainRevision;
  rainSubmit.disabled = true;
  setRainDisplay("Estimating…", "…");
  rainSourceBadge.textContent = auto ? "Auto · Live Data" : "Manual Input";
  rainMeta.textContent = auto
    ? `Running Rain Tomorrow ML automatically using live readings${city ? ` for ${city}` : ""}.`
    : "Running Rain Tomorrow ML using your entered station readings.";

  try {
    const data = await futureCropJson(`${API_BASE}/predict/ml`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (revision !== rainRevision) return;
    const willRain = data.RainTomorrow === "Yes";
    setRainDisplay(
      willRain ? "Rain estimated tomorrow" : "Rain unlikely tomorrow",
      willRain ? "Yes · Rain" : "No · Dry",
      willRain ? "is-rain" : "is-dry"
    );
    if (!auto) {
      setBackgroundVideo(willRain ? "/static/backgrounds/bg_rain.mp4" : "/static/backgrounds/bg_clear.mp4");
    }
    rainMeta.textContent = auto
      ? `Auto-estimated from live OpenWeather measurements${city ? ` (${city})` : ""}. Adjust any value below to test custom conditions.`
      : "Estimated from manual station measurements.";
  } catch (error) {
    if (revision !== rainRevision) return;
    setRainDisplay(error.message, "Error", "is-error");
  } finally {
    if (revision === rainRevision) {
      rainSubmit.disabled = false;
    }
  }
}

// ==================== City Weather Search ====================
async function searchWeather() {
  const city = cityInput.value.trim();
  if (!city) {
    setBanner(currentStatus, "Enter a city name.", true);
    return;
  }

  const revision = ++searchRevision;
  const query = new URLSearchParams({ city });
  searchBtn.disabled = true;
  updateCurrent({ city });
  updateForecast([], "Loading upcoming 3-hour weather intervals…");
  setBanner(currentStatus, "Loading current conditions…");
  setBanner(forecastStatus, "Loading forecast…");

  const [currentResult, forecastResult] = await Promise.allSettled([
    futureCropJson(`${API_BASE}/weather/current?${query}`),
    futureCropJson(`${API_BASE}/weather/forecast?${query}`)
  ]);

  if (revision !== searchRevision) return;

  let currentData = null;
  let forecastData = [];

  if (currentResult.status === "fulfilled") {
    currentData = currentResult.value;
    updateCurrent(currentData);
    setBanner(currentStatus, "");
  } else {
    setBanner(currentStatus, currentResult.reason.message, true);
  }

  if (forecastResult.status === "fulfilled") {
    forecastData = forecastResult.value.forecast || [];
    updateForecast(forecastData);
    setBanner(forecastStatus, "");
  } else {
    updateForecast([], "Forecast unavailable for this search.");
    setBanner(forecastStatus, forecastResult.reason.message, true);
  }

  searchBtn.disabled = false;

  if (currentData?.current && currentData.current.Temp != null) {
    const stationPayload = buildStationPayload(currentData.current, forecastData);
    populateRainForm(stationPayload);
    await estimateRainTomorrow(stationPayload, {
      auto: true,
      city: currentData.city || city
    });
  }
}

searchBtn.addEventListener("click", searchWeather);
cityInput.addEventListener("keydown", event => {
  if (event.key === "Enter") searchBtn.click();
});

document.querySelectorAll(".city-chip").forEach(chip => {
  chip.addEventListener("click", () => {
    cityInput.value = chip.dataset.city;
    searchWeather();
  });
});

document.querySelectorAll("[data-rain-preset]").forEach(btn => {
  btn.addEventListener("click", () => {
    const preset = rainPresets[btn.dataset.rainPreset];
    if (!preset) return;
    populateRainForm(preset);
    estimateRainTomorrow(preset, { auto: false });
  });
});

rainForm.addEventListener("submit", async event => {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(rainForm));
  for (const name of Object.keys(values)) {
    if (name !== "WindGustDir") values[name] = Number(values[name]);
  }
  await estimateRainTomorrow(values, { auto: false });
});

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("loading").classList.add("hidden");
  checkWeatherHealth();

  const weatherMenuToggle = document.getElementById("weatherMenuToggle");
  const weatherNavMenu = document.getElementById("weatherNavMenu");
  if (weatherMenuToggle && weatherNavMenu) {
    const setOpen = open => {
      weatherNavMenu.classList.toggle("active", open);
      weatherMenuToggle.setAttribute("aria-expanded", String(open));
      weatherMenuToggle.textContent = open ? "✕" : "☰";
    };
    weatherMenuToggle.addEventListener("click", () => setOpen(!weatherNavMenu.classList.contains("active")));
    window.addEventListener("resize", () => {
      if (window.innerWidth > 995) setOpen(false);
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") setOpen(false);
    });
  }
});
