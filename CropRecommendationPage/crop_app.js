/* Crop Recommendation - Interactive UI & Diagnostics */

const API_URL = window.FutureCropAPI.crop + "/predict";
const IMAGE_BASE = "/images";

const $ = id => document.getElementById(id);
const predictForm = $("predictForm");
const predictBtn = $("predictBtn");
const clearBtn = $("clearBtn");
const menuToggle = $("menuToggle");
const sidebar = $("sidebar");
const sidebarBackdrop = $("sidebarBackdrop");
const sidebarClose = $("sidebarClose");
const toaster = $("toaster");
const loadingOverlay = $("loading");
const exportBtn = $("exportBtn");

const inputs = {
  N: $("N"),
  P: $("P"),
  K: $("K"),
  temperature: $("temperature"),
  humidity: $("humidity"),
  ph: $("ph"),
  rainfall: $("rainfall")
};

const emptyState = $("emptyState");
const resultContent = $("resultContent");
const recommendedCrop = $("recommendedCrop");
const cropIcon = $("cropIcon");
const heroCropImg = $("heroCropImg");
const cropDescription = $("cropDescription");
const confidenceBadge = $("confidenceBadge");
const apiStatus = $("apiStatus");
const apiStatusDot = $("apiStatusDot");

const insightsSection = $("insightsSection");
const insightsList = $("insightsList");
const alternativesSection = $("alternativesSection");
const alternativesList = $("alternativesList");
const soilAnalysis = $("soilAnalysis");
const cropRequirements = $("cropRequirements");
const parametersDisplay = $("parametersDisplay");

let cropDatabase = {};

const presets = {
  rice: { N: 90, P: 42, K: 43, temperature: 25, humidity: 82, ph: 6.5, rainfall: 202 },
  chickpea: { N: 40, P: 72, K: 77, temperature: 17, humidity: 17, ph: 7.4, rainfall: 78 },
  cotton: { N: 133, P: 47, K: 24, temperature: 24.4, humidity: 79.2, ph: 7.23, rainfall: 90.8 }
};

let currentPrediction = null;

window.addEventListener("DOMContentLoaded", init);

async function init() {
  await loadCropDatabase();
  checkAPI();
  setupEventListeners();
}

function lookupCrop(rawName) {
  if (!rawName) return { name: "Unknown", icon: "🌱", desc: "Details unavailable." };
  const target = rawName.trim().toLowerCase();
  for (const [key, entry] of Object.entries(cropDatabase)) {
    if (key.toLowerCase() === target || entry.name?.toLowerCase() === target) {
      return entry;
    }
  }
  return { name: rawName, icon: "🌱", desc: "Details unavailable." };
}

async function checkAPI() {
  try {
    const response = await fetch(API_URL.replace("/predict", "/health") || API_URL, { method: "GET" });
    if (response.ok) {
      apiStatus.textContent = "API: Online";
      apiStatusDot.classList.add("online");
      apiStatusDot.classList.remove("offline");
    } else {
      throw new Error("API not responding");
    }
  } catch {
    apiStatus.textContent = "API: Offline";
    apiStatusDot.classList.add("offline");
    apiStatusDot.classList.remove("online");
    toast("Crop API unavailable. Start the crop recommendation backend.", true);
  }
}

function isMobileLayout() {
  return window.innerWidth <= 995;
}

function closeMobileSidebar() {
  sidebar.classList.remove("open");
  sidebarBackdrop?.classList.remove("active");
  if (isMobileLayout()) menuToggle.setAttribute("aria-expanded", "false");
}

function setupEventListeners() {
  predictForm.addEventListener("submit", handlePredict);
  clearBtn.addEventListener("click", handleClear);

  menuToggle.addEventListener("click", () => {
    if (isMobileLayout()) {
      const open = sidebar.classList.toggle("open");
      sidebarBackdrop?.classList.toggle("active", open);
      menuToggle.setAttribute("aria-expanded", String(open));
      return;
    }
    const collapsed = sidebar.classList.toggle("collapsed");
    for (const sel of [".topbar", ".main-grid", ".footer"]) {
      document.querySelector(sel)?.classList.toggle("sidebar-collapsed", collapsed);
    }
    menuToggle.setAttribute("aria-expanded", String(!collapsed));
  });

  sidebarClose?.addEventListener("click", closeMobileSidebar);
  sidebarBackdrop?.addEventListener("click", closeMobileSidebar);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeMobileSidebar();
  });

  exportBtn.addEventListener("click", handleExport);

  document.querySelectorAll(".quick-btn").forEach(btn => {
    btn.addEventListener("click", () => loadPreset(btn.dataset.preset));
  });
}

function loadPreset(preset) {
  const values = presets[preset];
  if (!values) return;
  Object.keys(values).forEach(key => {
    if (inputs[key]) inputs[key].value = values[key];
  });
  toast(`${preset.charAt(0).toUpperCase() + preset.slice(1)} sample data loaded.`);
}

async function handlePredict(e) {
  e.preventDefault();
  const payload = {
    N: parseFloat(inputs.N.value),
    P: parseFloat(inputs.P.value),
    K: parseFloat(inputs.K.value),
    temperature: parseFloat(inputs.temperature.value),
    humidity: parseFloat(inputs.humidity.value),
    ph: parseFloat(inputs.ph.value),
    rainfall: parseFloat(inputs.rainfall.value)
  };

  if (Object.values(payload).some(v => Number.isNaN(v))) {
    toast("Please fill in all fields with valid numbers.", true);
    return;
  }

  predictBtn.disabled = true;
  showLoading(true);
  try {
    const data = await futureCropJson(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    displayResults(data, payload);
    currentPrediction = { ...data, inputs: payload };
    closeMobileSidebar();
    toast("Recommendation generated successfully.");
  } catch (error) {
    toast(`Prediction failed: ${error.message}`, true);
  } finally {
    predictBtn.disabled = false;
    showLoading(false);
  }
}

async function loadCropDatabase() {
  try {
    const response = await fetch("/crops.json");
    cropDatabase = await response.json();
  } catch {
    cropDatabase = {};
  }
}

function applyCropImage(imgEl, imageFile, altText) {
  imgEl.onerror = () => {
    imgEl.hidden = true;
    imgEl.removeAttribute("src");
  };
  if (imageFile) {
    imgEl.src = `${IMAGE_BASE}/${imageFile}`;
    imgEl.alt = altText;
    imgEl.hidden = false;
  } else {
    imgEl.hidden = true;
    imgEl.removeAttribute("src");
  }
}

function displayResults(data, submitted) {
  const top = data.recommendations?.[0];
  if (!top) throw new Error("No crop recommendation was returned.");

  emptyState.classList.add("hide");
  resultContent.classList.remove("hide");

  const cropInfo = lookupCrop(top.crop);
  const scorePct = Math.round(top.confidence);

  cropIcon.textContent = cropInfo.icon || "🌾";
  applyCropImage(heroCropImg, cropInfo.image, cropInfo.name);
  recommendedCrop.textContent = cropInfo.name;
  cropDescription.textContent = cropInfo.desc;
  $("confidenceBar").style.width = `${Math.max(4, Math.min(100, top.confidence))}%`;

  confidenceBadge.innerHTML = `<span class="badge-icon">🎯</span><span>${scorePct}% Model score</span>`;

  $("confidence").textContent = `${scorePct}%`;
  $("rankedCrops").textContent = data.recommendations.length;
  $("submittedPH").textContent = submitted.ph.toFixed(1);

  updateCropDetails(cropInfo);
  displaySoilAnalysis(submitted);
  displayTopRecommendations(data.recommendations);
  generateInsights(submitted);
  displayParameters(submitted);
}

function displayTopRecommendations(recommendations) {
  const alternatives = recommendations.slice(1, 5);
  if (alternatives.length > 0) {
    alternativesList.replaceChildren(...alternatives.map((rec, idx) => {
      const info = lookupCrop(rec.crop);
      const card = document.createElement("div");
      card.className = "alternative-card";

      const topRow = document.createElement("div");
      topRow.className = "alt-top";

      const rank = document.createElement("span");
      rank.className = "alt-rank";
      rank.textContent = `#${idx + 2}`;

      const icon = document.createElement("span");
      icon.textContent = info.icon || "🌱";

      const name = document.createElement("span");
      name.textContent = info.name;

      const score = document.createElement("span");
      score.className = "alt-score";
      score.textContent = `${rec.confidence.toFixed(1)}%`;

      topRow.append(rank, icon, name, score);

      const bar = document.createElement("div");
      bar.className = "alt-bar";
      const fill = document.createElement("div");
      fill.className = "alt-bar-fill";
      fill.style.width = `${Math.max(3, Math.min(100, rec.confidence))}%`;
      bar.appendChild(fill);

      card.append(topRow, bar);
      return card;
    }));
    alternativesSection.classList.remove("hide");
  } else {
    alternativesList.replaceChildren();
    alternativesSection.classList.add("hide");
  }
}

function updateCropDetails(cropInfo) {
  $("cropDetailName").textContent = cropInfo.name;
  $("cropDetailDesc").textContent = cropInfo.desc;
  $("cropDetailPlaceholder").textContent = cropInfo.icon || "🌾";

  applyCropImage($("cropDetailImg"), cropInfo.image, cropInfo.name);
  cropRequirements.classList.toggle("hide", !cropInfo.requirements);

  if (cropInfo.requirements) {
    $("reqTemp").textContent = cropInfo.requirements.temp;
    $("reqHumidity").textContent = cropInfo.requirements.humidity;
    $("reqRainfall").textContent = cropInfo.requirements.rainfall;
    $("reqPH").textContent = cropInfo.requirements.ph;
  }
}

function displaySoilAnalysis(submitted) {
  $("npkRatio").textContent = `${submitted.N.toFixed(0)}:${submitted.P.toFixed(0)}:${submitted.K.toFixed(0)}`;
  const npkBalance = analyzeNPK(submitted.N, submitted.P, submitted.K);
  $("npkStatus").textContent = npkBalance.status;
  $("npkStatus").className = `analysis-status ${npkBalance.class}`;

  $("phAnalysis").textContent = submitted.ph.toFixed(1);
  const phAnalysis = analyzePH(submitted.ph);
  $("phStatus").textContent = phAnalysis.status;
  $("phStatus").className = `analysis-status ${phAnalysis.class}`;

  const climateScore = analyzeClimate(submitted.temperature, submitted.humidity, submitted.rainfall);
  $("climateAnalysis").textContent = climateScore.label;
  $("climateStatus").textContent = climateScore.status;
  $("climateStatus").className = `analysis-status ${climateScore.class}`;

  soilAnalysis.classList.remove("hide");
}

function analyzeNPK(n, p, k) {
  const total = n + p + k;
  if (!total) return { status: "No nutrients entered", class: "moderate" };
  const nRatio = n / total;
  if (nRatio > 0.5) return { status: "High Nitrogen", class: "good" };
  if (nRatio > 0.3) return { status: "Balanced", class: "good" };
  return { status: "N Deficient", class: "moderate" };
}

function analyzePH(ph) {
  if (ph >= 6.0 && ph <= 7.5) return { status: "Optimal", class: "good" };
  if ((ph >= 5.5 && ph < 6.0) || (ph > 7.5 && ph <= 8.0)) return { status: "Acceptable", class: "moderate" };
  return { status: "Needs Adjustment", class: "poor" };
}

function analyzeClimate(temp, humidity, rainfall) {
  let score = 0;
  if (temp >= 15 && temp <= 35) score += 33;
  else if (temp >= 10 && temp <= 40) score += 20;

  if (humidity >= 40 && humidity <= 80) score += 33;
  else if (humidity >= 30 && humidity <= 90) score += 20;

  if (rainfall >= 50 && rainfall <= 250) score += 34;
  else if (rainfall >= 30 && rainfall <= 300) score += 20;

  if (score >= 80) return { label: "Excellent", status: "Highly Suitable", class: "good" };
  if (score >= 60) return { label: "Good", status: "Suitable", class: "good" };
  if (score >= 40) return { label: "Fair", status: "Moderate", class: "moderate" };
  return { label: "Challenging", status: "Difficult", class: "poor" };
}

function generateInsights(submitted) {
  const insights = [];
  if (submitted.ph < 5.5) insights.push("🧪 Soil is acidic — consider lime application to raise pH levels.");
  else if (submitted.ph > 7.5) insights.push("🧪 Soil is alkaline — sulfur or organic amendments may help lower pH.");

  const total = submitted.N + submitted.P + submitted.K;
  if (total > 0 && submitted.N / total > 0.5) {
    insights.push("🌱 High nitrogen share detected — supports strong vegetative growth.");
  }
  if (submitted.temperature > 30) {
    insights.push("🌡️ High temperature zone — monitor soil moisture and schedule irrigation accordingly.");
  }
  if (submitted.rainfall > 200) {
    insights.push("🌧️ High rainfall area — ensure adequate drainage to avoid waterlogging.");
  }

  if (insights.length > 0) {
    insightsList.replaceChildren(...insights.map(text => {
      const item = document.createElement("div");
      item.className = "insight-item";
      item.textContent = text;
      return item;
    }));
    insightsSection.classList.remove("hide");
  } else {
    insightsList.replaceChildren();
    insightsSection.classList.add("hide");
  }
}

function displayParameters(submitted) {
  $("displayN").textContent = `${submitted.N.toFixed(1)} kg/ha`;
  $("displayP").textContent = `${submitted.P.toFixed(1)} kg/ha`;
  $("displayK").textContent = `${submitted.K.toFixed(1)} kg/ha`;
  $("displayTemp").textContent = `${submitted.temperature.toFixed(1)}°C`;
  $("displayHumidity").textContent = `${submitted.humidity.toFixed(1)}%`;
  $("displayPH").textContent = submitted.ph.toFixed(1);
  $("displayRainfall").textContent = `${submitted.rainfall.toFixed(1)} mm`;
  parametersDisplay.classList.remove("hide");
}

function handleClear() {
  predictForm.reset();
  emptyState.classList.remove("hide");
  resultContent.classList.add("hide");
  cropRequirements.classList.add("hide");
  parametersDisplay.classList.add("hide");
  soilAnalysis.classList.add("hide");
  insightsSection.classList.add("hide");
  alternativesSection.classList.add("hide");
  heroCropImg.hidden = true;
  heroCropImg.removeAttribute("src");
  $("confidenceBar").style.width = "0%";

  confidenceBadge.innerHTML = `<span class="badge-icon">🎯</span><span>— Confidence</span>`;
  $("cropDetailName").textContent = "No crop selected";
  $("cropDetailDesc").textContent = "Recommendation details and optimal conditions will appear here after analysis.";
  $("cropDetailPlaceholder").textContent = "🌾";
  $("cropDetailImg").removeAttribute("src");
  $("cropDetailImg").hidden = true;

  toast("Form cleared.");
}

function handleExport() {
  if (!currentPrediction) {
    toast("No prediction to export. Run analysis first.", true);
    return;
  }

  const rawCrop = currentPrediction.recommendations?.[0]?.crop || "Unknown";
  const cropInfo = lookupCrop(rawCrop);
  const exportData = {
    timestamp: new Date().toISOString(),
    recommended_crop: cropInfo.name,
    all_recommendations: currentPrediction.recommendations || [],
    inputs: currentPrediction.inputs,
    confidence: currentPrediction.recommendations[0].confidence
  };

  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `crop_recommendation_${Date.now()}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  toast("Recommendation report exported.");
}

function showLoading(show = true) {
  loadingOverlay.classList.toggle("hide", !show);
}

function toast(msg, bad = false) {
  const n = document.createElement("div");
  n.className = bad ? "toast error" : "toast";
  n.textContent = msg;
  toaster.appendChild(n);
  setTimeout(() => n.remove(), 3400);
}
