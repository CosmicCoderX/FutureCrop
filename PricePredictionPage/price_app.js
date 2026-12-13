const api = window.FutureCropAPI.price;
const $ = id => document.getElementById(id);
const selects = ["commodity", "state", "district", "market", "variety"].map($);
const placeholders = ["Select a crop", "Select a state", "Select a district", "Select a market", "All varieties"];
const responses = ["commodities", "states", "districts", "markets", "varieties"];
const routes = ["/models", "/states", "/districts", "/markets", "/varieties"];
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
const wpiMethods = {
  last_value: "Last observed index",
  seasonal_naive: "Seasonal naive (YoY)",
  seasonal_ridge: "Seasonal ridge regression",
  decision_tree: "Decision tree"
};

let choicesRevision = 0;
let historyRevision = 0;
let chart;
let wpiChart;
let history = { dates: [], prices: [] };
let lastWpiExport = null;
let crops = {};

function showToast(message, error = false) {
  const toaster = $("toaster");
  if (!toaster) return;
  const toast = document.createElement("div");
  toast.className = `toast${error ? " error" : ""}`;
  toast.textContent = message;
  toaster.appendChild(toast);
  setTimeout(() => toast.remove(), 3400);
}

function options(index, values) {
  selects[index].replaceChildren(
    new Option(placeholders[index], ""),
    ...values.map(value => new Option(value, value))
  );
  selects[index].disabled = !values.length;
}

function context(count = selects.length) {
  return Object.fromEntries(
    selects.slice(0, count).filter(select => select.value).map(select => [select.id, select.value])
  );
}

function get(route, values) {
  const search = new URLSearchParams(values);
  return futureCropJson(`${api}${route}${search.size ? "?" + search : ""}`, { cache: "no-store" });
}

function notify(message, type = "success") {
  const target = $("result");
  target.textContent = message;
  target.classList.toggle("hide", !message);
  target.classList.remove("error", "replay");
  if (type === true || type === "error") {
    target.classList.add("error");
    target.setAttribute("role", "alert");
  } else {
    if (type === "replay") target.classList.add("replay");
    target.setAttribute("role", "status");
  }
}

function resetEstimateDisplay() {
  const predPct = $("predictedPct");
  $("predictedPrice").textContent = "—";
  predPct.textContent = "—";
  predPct.classList.remove("positive", "negative");
  if (chart) {
    chart.data.labels = [...history.dates];
    chart.data.datasets[0].data = [...history.prices];
    chart.data.datasets[1].data = [];
    chart.update();
  }
}

function showHistory(data) {
  history = data;
  const prices = data.prices || [];
  const dates = data.dates || [];
  const last = prices.at(-1);
  const highest = prices.length ? Math.max(...prices) : undefined;
  const lowest = prices.length ? Math.min(...prices) : undefined;
  const avg = prices.length ? prices.reduce((sum, val) => sum + val, 0) / prices.length : undefined;

  $("currentPrice").textContent = last === undefined ? "—" : rupees.format(last);
  $("currentDateSub").textContent = dates.at(-1) ? `as of ${dates.at(-1)}` : "per quintal";
  $("peakMonth").textContent = highest === undefined ? "—" : rupees.format(highest);
  if (highest !== undefined) {
    const peakDate = dates[prices.indexOf(highest)];
    $("peakSub").textContent = peakDate ? `recorded ${peakDate}` : "per quintal";
  } else {
    $("peakSub").textContent = "per quintal";
  }

  $("marketLabel").textContent = [data.market, data.district, data.state].filter(Boolean).join(" · ") || "No market selected";
  $("metaWindow").textContent = dates[0] || "—";
  $("metaUsed").textContent = dates.at(-1) || "—";
  $("metaCount").textContent = dates.length ? `${dates.length} day${dates.length === 1 ? "" : "s"}` : "—";
  $("chartNote").textContent = last === undefined ? "" : "Daily median of reported modal prices (₹/quintal).";

  $("marketStats").hidden = !prices.length;
  if (prices.length) {
    $("statMin").textContent = rupees.format(lowest);
    $("statAvg").textContent = rupees.format(avg);
    $("statSpread").textContent = rupees.format(highest - lowest);
  }

  $("historyCountBadge").textContent = `${dates.length} day${dates.length === 1 ? "" : "s"}`;
  $("historyTable").replaceChildren(...dates.map((date, i) => {
    const row = document.createElement("tr");
    row.insertCell().textContent = date;
    const priceCell = row.insertCell();
    priceCell.className = "num";
    priceCell.textContent = rupees.format(prices[i]);
    return row;
  }));
  $("historyDetails").hidden = !dates.length;
  $("chartEmpty").classList.toggle("hide", Boolean(dates.length));

  resetEstimateDisplay();
}

function plotEstimateOnChart(estimate) {
  if (!chart || !history.dates.length) return;
  const labels = [...history.dates];
  const observed = [...history.prices];
  const targetDate = estimate.target_date;
  const estPrice = estimate.estimated_modal_price;

  let estimateSeries;
  if (labels.includes(targetDate)) {
    const idx = labels.indexOf(targetDate);
    estimateSeries = labels.map((_, i) => (i === idx ? estPrice : null));
  } else {
    labels.push(targetDate);
    observed.push(null);
    estimateSeries = labels.map((_, i) => {
      if (i === labels.length - 2) return history.prices.at(-1);
      if (i === labels.length - 1) return estPrice;
      return null;
    });
  }

  chart.data.labels = labels;
  chart.data.datasets[0].data = observed;
  chart.data.datasets[1].data = estimateSeries;
  chart.update();
}

const cropImageAliases = {
  apple: "apple.jpg",
  arhar: "wpi/arhar.jpg",
  arhardal: "wpi/arhar.jpg",
  bajra: "bajra.jpg",
  banana: "banana.jpg",
  barley: "wpi/barley.jpg",
  bengalgram: "wpi/gram.jpg",
  bengalgramdal: "wpi/gram.jpg",
  bittergourd: "bittergourd.jpg",
  blackgram: "blackgram.jpg",
  blackgramdal: "wpi/urad.jpg",
  bottlegourd: "bottlegourd.jpeg",
  brinjal: "brinjal.jpg",
  cabbage: "cabbage.jpeg",
  capsicum: "capsicum.webp",
  carrot: "carrot.webp",
  cauliflower: "cauliflower.jpg",
  chana: "chickpea.jpg",
  chickpea: "chickpea.jpg",
  chilly: "greenchilli.jpg",
  chilli: "greenchilli.jpg",
  coconut: "coconut.jpg",
  coffee: "coffee.jpg",
  copra: "wpi/copra.jpg",
  coriander: "coriander.jpg",
  cotton: "cotton.jpg",
  garlic: "garlic.jpg",
  gram: "wpi/gram.jpg",
  grapes: "grapes.jpg",
  greenchilli: "greenchilli.jpg",
  greenchilly: "greenchilli.jpg",
  greengram: "mungbean.jpg",
  groundnut: "groundnut.jpg",
  jowar: "jowar.jpg",
  jute: "jute.jpg",
  kabuli: "chickpea.jpg",
  kidneybeans: "kidneybeans.jpg",
  lentil: "lentil.jpg",
  maize: "maize.jpg",
  mango: "mango.jpg",
  masoor: "wpi/masoor.jpg",
  moong: "mungbean.jpg",
  mothbeans: "mothbeans.jpeg",
  mungbean: "mungbean.jpg",
  muskmelon: "muskmelon.jpg",
  mustard: "mustard.jpeg",
  nigerseed: "wpi/niger.jpg",
  onion: "onion.jpg",
  orange: "orange.jpg",
  paddy: "wpi/paddy.jpg",
  papaya: "papaya.jpg",
  pigeonpeas: "pigeonpeas.jpg",
  pomegranate: "pomegranate.jpg",
  potato: "potato.jpg",
  pumpkin: "pumpkin.jpg",
  ragi: "wpi/ragi.jpg",
  rapeseed: "wpi/rape.jpg",
  redgram: "pigeonpeas.jpg",
  rice: "rice.jpg",
  safflower: "wpi/safflower.jpg",
  sesamum: "wpi/sesamum.jpg",
  soyabean: "soybean.jpg",
  soybean: "soybean.jpg",
  spinach: "spinach.jpg",
  sugarcane: "sugarcane.jpg",
  sunflower: "sunflower.jpeg",
  tinda: "tinda.png",
  tomato: "tomato.jpg",
  turmeric: "turmeric.jpg",
  urad: "wpi/urad.jpg",
  watermelon: "watermelon.jpg",
  wheat: "wheat.jpg"
};

function normalizeCropKey(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+-\s+.*$/, "")
    .replace(/[^a-z0-9]+/g, "");
}

function resolveCropMeta(rawName) {
  if (!rawName) return null;
  const lower = rawName.trim().toLowerCase();
  const baseNorm = normalizeCropKey(rawName);
  let matched = null;

  for (const [key, entry] of Object.entries(crops)) {
    const keyLower = key.toLowerCase();
    const entryNameLower = entry.name?.toLowerCase() || "";
    if (
      keyLower === lower ||
      entryNameLower === lower ||
      normalizeCropKey(key) === baseNorm ||
      normalizeCropKey(entry.name) === baseNorm
    ) {
      matched = entry;
      break;
    }
  }

  const imageFile = matched?.image || cropImageAliases[baseNorm] || null;
  return {
    name: matched?.name || rawName,
    desc: matched?.desc || `Market price series and seasonal mandi records for ${rawName}.`,
    icon: matched?.icon || "🌾",
    image: imageFile,
    requirements: matched?.requirements || null
  };
}

function showCrop() {
  const name = selects[0].value;
  const item = resolveCropMeta(name);
  $("cropName").textContent = item?.name || "—";
  $("cropDesc").textContent = item?.desc || "Select a crop to see agronomic notes and market window details.";
  $("cropImgPlaceholder").textContent = item?.icon || "🌾";

  const image = $("cropImg");
  image.onload = null;
  image.onerror = () => {
    image.hidden = true;
    image.removeAttribute("src");
  };
  if (item?.image) {
    const nextSrc = `/images/${item.image}`;
    image.hidden = false;
    if (image.getAttribute("src") !== nextSrc) {
      image.src = nextSrc;
    }
  } else {
    image.hidden = true;
    image.removeAttribute("src");
  }
  image.alt = item?.name || "Crop preview";

  const reqBox = $("cropReqs");
  const reqs = item?.requirements;
  if (reqs) {
    const pairs = [
      ["Temp", reqs.temp],
      ["Humidity", reqs.humidity],
      ["Rainfall", reqs.rainfall],
      ["pH", reqs.ph]
    ].filter(([, val]) => Boolean(val));
    reqBox.replaceChildren(...pairs.map(([label, val]) => {
      const pill = document.createElement("span");
      pill.className = "req-pill";
      const strong = document.createElement("strong");
      strong.textContent = label;
      pill.append(strong, document.createTextNode(val));
      return pill;
    }));
    reqBox.classList.toggle("hide", !pairs.length);
  } else {
    reqBox.replaceChildren();
    reqBox.classList.add("hide");
  }
}

async function changeSelection(index) {
  const revision = ++choicesRevision;
  historyRevision++;
  $("loading").classList.add("hide");
  $("predictBtn").disabled = false;
  for (let i = index + 1; i < selects.length; i++) options(i, []);
  showHistory({ dates: [], prices: [] });
  notify("");
  if (index <= 0) showCrop();
  if (index >= selects.length - 1 || (index >= 0 && !selects[index].value)) return;
  try {
    const next = index + 1;
    const data = await get(routes[next], context(next));
    if (choicesRevision === revision) {
      const list = data[responses[next]];
      options(next, list);
      if (next === 0) $("modelCount").textContent = `${data.commodities.length} crops with records`;
      return list;
    }
  } catch (error) {
    if (choicesRevision === revision) notify(error.message, true);
  }
  return [];
}

async function loadEstimate() {
  const values = context();
  if (selects.slice(0, 4).some(select => !select.value)) {
    notify("Select a crop, state, district and market.", true);
    return;
  }
  const revision = ++historyRevision;
  const button = $("predictBtn");
  button.disabled = true;
  $("loading").classList.remove("hide");
  notify("");
  try {
    const data = await get("/series_by_context", values);
    if (historyRevision !== revision) return;
    showHistory(data);
    const historical = $("historicalReplay").checked;
    const estimate = await futureCropJson(`${api}/predict_by_context`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...values, historical_replay: historical })
    });
    if (historyRevision !== revision) return;

    $("predictedPrice").textContent = rupees.format(estimate.estimated_modal_price);
    const predPct = $("predictedPct");
    const lastPrice = data.prices.at(-1);
    if (lastPrice && lastPrice > 0) {
      const pct = ((estimate.estimated_modal_price - lastPrice) / lastPrice) * 100;
      const sign = pct > 0 ? "+" : "";
      predPct.textContent = `${estimate.target_date} · ${sign}${pct.toFixed(1)}% vs latest`;
      predPct.classList.toggle("positive", pct > 0.05);
      predPct.classList.toggle("negative", pct < -0.05);
    } else {
      predPct.textContent = `${estimate.target_date} · per quintal`;
      predPct.classList.remove("positive", "negative");
    }

    plotEstimateOnChart(estimate);
    const label = historical ? "Historical replay" : "Next-day estimate";
    notify(
      `${label} for ${estimate.target_date}: ${rupees.format(estimate.estimated_modal_price)}/quintal. `
      + `Baseline carries forward the observed price from ${estimate.observation_date}.`,
      historical ? "replay" : "success"
    );
  } catch (error) {
    if (historyRevision === revision) notify(error.message, true);
  } finally {
    if (historyRevision === revision) {
      button.disabled = false;
      $("loading").classList.add("hide");
    }
  }
}

async function loadSampleMarket() {
  const sampleBtn = $("sampleBtn");
  sampleBtn.disabled = true;
  const preferred = ["Brinjal", "Gujarat", "Amreli", "Damnagar", "Other"];
  try {
    if (!selects[0].options.length || selects[0].disabled) {
      await changeSelection(-1);
    }
    for (let i = 0; i < selects.length; i++) {
      const select = selects[i];
      const available = [...select.options].map(opt => opt.value).filter(Boolean);
      if (!available.length) break;
      const choice = available.includes(preferred[i]) ? preferred[i] : available[0];
      select.value = choice;
      if (i < selects.length - 1) {
        await changeSelection(i);
      }
    }
    await loadEstimate();
    closeMobileSidebar();
    showToast("Sample mandi data loaded.");
  } catch (error) {
    notify(error.message, true);
  } finally {
    sampleBtn.disabled = false;
  }
}

function downloadCsv(filename, headerRow, dataRows) {
  const csv = [headerRow, ...dataRows].join("\n");
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportHistory() {
  if (!history.dates.length) {
    showToast("Load price history before exporting.", true);
    return;
  }
  const rows = history.dates.map((date, i) => `${date},${history.prices[i]}`);
  downloadCsv("futurecrop-market-history.csv", "Date,Modal price (INR/quintal)", rows);
  showToast("Mandi price history exported.");
}

function exportWpi() {
  if (!lastWpiExport?.rows?.length) {
    showToast("Load a WPI forecast before exporting.", true);
    return;
  }
  const { crop, period, rows } = lastWpiExport;
  const replay = period === "backtest";
  const header = replay ? "Month,Estimate,Last-value baseline,Observed" : "Month,Estimate,Last-value baseline";
  const lines = rows.map(item => [item.month, item.estimate, item.baseline, ...(replay ? [item.actual] : [])].join(","));
  downloadCsv(`futurecrop-wpi-${crop.toLowerCase()}-${period}.csv`, header, lines);
  showToast(`WPI ${crop} forecast exported.`);
}

function setupChart() {
  if (typeof Chart === "undefined") {
    $("priceChart").parentElement.hidden = true;
    return;
  }
  const canvas = $("priceChart");
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 0, 320);
  gradient.addColorStop(0, "rgba(55, 212, 132, 0.28)");
  gradient.addColorStop(1, "rgba(55, 212, 132, 0.0)");

  chart = new Chart(canvas, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        {
          label: "Observed modal price",
          data: [],
          borderColor: "#37d484",
          backgroundColor: gradient,
          fill: "start",
          tension: 0.28,
          borderWidth: 2.5,
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBackgroundColor: "#37d484",
          pointBorderColor: "#070908",
          pointBorderWidth: 1.5
        },
        {
          label: "Estimated price",
          data: [],
          borderColor: "#f0b63a",
          backgroundColor: "#f0b63a",
          borderDash: [6, 5],
          borderWidth: 2.5,
          tension: 0,
          fill: false,
          pointRadius: ctx => (ctx.dataIndex === ctx.dataset.data.length - 1 ? 6 : 0),
          pointHoverRadius: 7,
          pointBackgroundColor: "#f0b63a",
          pointBorderColor: "#070908",
          pointBorderWidth: 2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "rgba(13, 17, 15, 0.95)",
          titleColor: "#ecf3ef",
          bodyColor: "#cbd6d1",
          borderColor: "rgba(255,255,255,0.14)",
          borderWidth: 1,
          padding: 10,
          callbacks: {
            label: item => `${item.dataset.label}: ${rupees.format(item.parsed.y)}`
          }
        }
      },
      scales: {
        x: {
          ticks: { color: "#93a19d", maxRotation: 0 },
          grid: { color: "rgba(255, 255, 255, 0.05)" }
        },
        y: {
          ticks: { color: "#93a19d", callback: value => rupees.format(value) },
          grid: { color: "rgba(255, 255, 255, 0.06)" }
        }
      }
    }
  });
}

function setupWpi() {
  const form = $("wpiForm");
  const crop = $("wpiCrop");
  const period = $("wpiPeriod");
  const button = $("wpiSubmit");
  const status = $("wpiStatus");
  const results = $("wpiResults");
  const actualHeader = $("wpiActual");
  const canvas = $("wpiChart");
  if (typeof Chart === "undefined") canvas.parentElement.hidden = true;

  async function loadForecast() {
    if (!crop.value) return;
    button.disabled = crop.disabled = period.disabled = true;
    status.classList.remove("error");
    status.textContent = "Loading monthly WPI forecast…";
    try {
      const data = await get("/wpi/forecast", { crop: crop.value });
      const replay = period.value === "backtest";
      const rows = data[period.value];
      const testPeriod = `${data.backtest[0].month} to ${data.backtest.at(-1).month}`;
      const selected = data.holdout_scores[data.method];
      const baseline = data.holdout_scores.last_value;

      status.textContent = `${data.crop} uses ${wpiMethods[data.method]}. `
        + `Holdout MAE (${testPeriod}): ${selected.mae} vs ${baseline.mae} baseline. `
        + (replay ? `Estimates generated before ${rows[0].month}.` : `Projected 12 months from ${data.observed_through}.`);

      const photo = $("wpiPhoto");
      photo.alt = data.crop;
      photo.onerror = () => { photo.style.display = "none"; };
      photo.style.display = "block";
      photo.src = "/images/wpi/" + encodeURIComponent(data.crop.toLowerCase()) + ".jpg";

      $("wpiCropName").textContent = data.crop;
      $("wpiRange").textContent = `${rows[0].month} to ${rows.at(-1).month} · ${data.unit}`;
      $("wpiMethodValue").textContent = wpiMethods[data.method] || data.method;
      $("wpiMaeValue").textContent = `${selected.mae} pts`;
      $("wpiMaeValue").classList.toggle("better", selected.mae < baseline.mae);
      $("wpiBaselineMaeValue").textContent = `${baseline.mae} pts`;
      $("wpiSpanValue").textContent = `${data.observed_from} → ${data.observed_through}`;

      lastWpiExport = { crop: data.crop, period: period.value, rows };

      actualHeader.hidden = !replay;
      $("wpiRows").replaceChildren(...rows.map(item => {
        const row = document.createElement("tr");
        const monthCell = row.insertCell();
        monthCell.textContent = item.month;
        for (const value of [item.estimate, item.baseline, ...(replay ? [item.actual] : [])]) {
          const cell = row.insertCell();
          cell.className = "num";
          cell.textContent = Number(value).toFixed(2);
        }
        return row;
      }));
      results.hidden = false;

      if (typeof Chart !== "undefined") {
        wpiChart?.destroy();
        const datasets = [
          {
            label: "Estimated WPI",
            data: rows.map(row => row.estimate),
            borderColor: "#60a5fa",
            backgroundColor: "rgba(96, 165, 250, 0.14)",
            borderDash: [6, 4],
            borderWidth: 2.5,
            tension: 0.25,
            pointRadius: 3.5
          }
        ];
        if (data.method !== "last_value") {
          datasets.push({
            label: "Last-value baseline",
            data: rows.map(row => row.baseline),
            borderColor: "#94a3b8",
            borderDash: [2, 4],
            borderWidth: 1.8,
            tension: 0,
            pointRadius: 2
          });
        }
        if (replay) {
          datasets.unshift({
            label: "Observed WPI",
            data: rows.map(row => row.actual),
            borderColor: "#37d484",
            backgroundColor: "rgba(55, 212, 132, 0.14)",
            borderWidth: 2.5,
            tension: 0.25,
            pointRadius: 3.5
          });
        }
        wpiChart = new Chart(canvas, {
          type: "line",
          data: { labels: rows.map(row => row.month), datasets },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: {
              legend: { labels: { color: "#cbd6d1", usePointStyle: true, padding: 16 } },
              tooltip: {
                backgroundColor: "rgba(13, 17, 15, 0.95)",
                titleColor: "#ecf3ef",
                bodyColor: "#cbd6d1",
                borderColor: "rgba(255,255,255,0.14)",
                borderWidth: 1,
                padding: 10
              }
            },
            scales: {
              x: {
                ticks: { color: "#93a19d" },
                grid: { color: "rgba(255, 255, 255, 0.05)" }
              },
              y: {
                ticks: { color: "#93a19d" },
                grid: { color: "rgba(255, 255, 255, 0.06)" },
                title: { display: true, text: "WPI points", color: "#93a19d" }
              }
            }
          }
        });
      }
    } catch (error) {
      status.classList.add("error");
      status.textContent = error.message;
    } finally {
      button.disabled = crop.disabled = period.disabled = false;
    }
  }

  crop.addEventListener("change", loadForecast);
  period.addEventListener("change", loadForecast);
  form.addEventListener("submit", event => {
    event.preventDefault();
    loadForecast();
  });
  get("/wpi/crops").then(data => {
    crop.replaceChildren(...data.crops.map(name => new Option(name, name)));
    crop.value = data.crops.includes("Wheat") ? "Wheat" : data.crops[0];
    loadForecast();
  }).catch(error => {
    status.classList.add("error");
    status.textContent = error.message;
  });
}

function isMobileLayout() {
  return window.innerWidth <= 995;
}

function closeMobileSidebar() {
  $("sidebar").classList.remove("open");
  $("sidebarBackdrop").classList.remove("active");
  if (isMobileLayout()) $("menuToggle").setAttribute("aria-expanded", "false");
}

function toggleSidebar() {
  if (isMobileLayout()) {
    const isOpen = $("sidebar").classList.toggle("open");
    $("sidebarBackdrop").classList.toggle("active", isOpen);
    $("menuToggle").setAttribute("aria-expanded", String(isOpen));
    return;
  }
  const collapsed = $("sidebar").classList.toggle("collapsed");
  for (const selector of [".topbar", ".view-bar", ".main-grid", ".footer"]) {
    document.querySelector(selector)?.classList.toggle("sidebar-collapsed", collapsed);
  }
  $("menuToggle").setAttribute("aria-expanded", String(!collapsed));
  setTimeout(() => {
    chart?.resize();
    wpiChart?.resize();
  }, 300);
}

function setupViewTabs() {
  const tabs = document.querySelectorAll(".view-tab");
  const sections = document.querySelectorAll("[data-section]");
  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      const view = tab.dataset.view;
      tabs.forEach(item => {
        const active = item === tab;
        item.classList.toggle("active", active);
        item.setAttribute("aria-selected", String(active));
      });
      sections.forEach(section => {
        const match = view === "all" || section.dataset.section === view;
        section.classList.toggle("hide", !match);
      });
      chart?.resize();
      wpiChart?.resize();
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  setupChart();
  setupWpi();
  setupViewTabs();

  selects.forEach((select, index) => select.addEventListener("change", () => changeSelection(index)));
  $("predictBtn").addEventListener("click", loadEstimate);
  $("sampleBtn").addEventListener("click", loadSampleMarket);
  $("historicalReplay").addEventListener("change", () => {
    historyRevision++;
    $("loading").classList.add("hide");
    $("predictBtn").disabled = false;
    resetEstimateDisplay();
    notify("");
  });
  $("clearBtn").addEventListener("click", () => {
    selects[0].value = "";
    changeSelection(0);
    showToast("Market selection cleared.");
  });
  $("exportBtn").addEventListener("click", exportHistory);
  $("wpiExportBtn").addEventListener("click", exportWpi);
  $("fullscreenBtn").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.querySelector(".chart-panel").requestFullscreen();
    } catch {
      showToast("Fullscreen unavailable in this browser.", true);
    }
  });

  $("menuToggle").addEventListener("click", toggleSidebar);
  $("sidebarClose").addEventListener("click", closeMobileSidebar);
  $("sidebarBackdrop").addEventListener("click", closeMobileSidebar);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") closeMobileSidebar();
  });

  get("/health").then(data => {
    $("apiStatus").textContent = data.ok ? "API: Online" : "No market data loaded";
    $("apiStatusDot").classList.add(data.ok ? "online" : "offline");
    if (data.ok && !data.forecast_available && data.historical_replay_available) {
      $("historicalReplay").checked = true;
      $("apiStatus").textContent = `API: Online (replay · latest ${data.latest_date})`;
    }
  }).catch(() => {
    $("apiStatus").textContent = "Market API unavailable";
    $("apiStatusDot").classList.add("offline");
  });

  futureCropJson("/crops.json").then(data => {
    crops = data;
    showCrop();
  }).catch(() => {});

  changeSelection(-1);
});
