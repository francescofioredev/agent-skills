/* Universal section renderer — driven entirely by data/metrics.json.
   Charts rendered via Chart.js with dark-theme defaults.
   No section-specific code — works for any section. */

function byId(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* ── Chart.js dark theme defaults ── */
var PALETTE = ["#00d4aa", "#6c8fff", "#f59e3f", "#a78bfa", "#ff4d6d", "#22d97b", "#fbbf24"];

if (typeof Chart !== "undefined") {
  Chart.defaults.color = "#6b7a9a";
  Chart.defaults.borderColor = "#1f2a40";
  Chart.defaults.font.family = "'Outfit', sans-serif";
  Chart.defaults.plugins.tooltip.backgroundColor = "#111520";
  Chart.defaults.plugins.tooltip.borderColor = "#1f2a40";
  Chart.defaults.plugins.tooltip.borderWidth = 1;
  Chart.defaults.plugins.tooltip.titleFont = { family: "'DM Mono', monospace", size: 11 };
  Chart.defaults.plugins.tooltip.bodyFont = { family: "'Outfit', sans-serif", size: 13 };
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.legend.labels.font = { family: "'DM Mono', monospace", size: 11 };
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.pointStyle = "rectRounded";
  Chart.defaults.responsive = true;
  Chart.defaults.maintainAspectRatio = true;
}

/* Apply default colors to datasets that don't specify their own */
function applyDefaultColors(datasets) {
  datasets.forEach(function (ds, i) {
    var color = PALETTE[i % PALETTE.length];
    if (!ds.backgroundColor) {
      ds.backgroundColor = color + "cc";
    }
    if (!ds.borderColor) {
      ds.borderColor = color;
    }
    if (ds.type === "line" || (!ds.type && false)) {
      ds.tension = ds.tension || 0.3;
      ds.pointRadius = ds.pointRadius || 4;
      ds.pointHoverRadius = ds.pointHoverRadius || 6;
      ds.borderWidth = ds.borderWidth || 3;
      ds.fill = ds.fill !== undefined ? ds.fill : false;
    }
  });
}

/* ── KPI rendering with source modal ── */
var kpiModalState = { items: [], trigger: null };

function renderKpis(items) {
  var root = byId("kpiStrip");
  kpiModalState.items = Array.isArray(items) ? items : [];
  root.innerHTML = items.map(function (item, index) {
    return '<article class="kpi-card">' +
      '<h3>' + escapeHtml(item.label) + '</h3>' +
      '<div class="value">' + escapeHtml(item.value) + '</div>' +
      '<p class="note">' + escapeHtml(item.note) + '</p>' +
      (Array.isArray(item.sources) && item.sources.length
        ? '<button type="button" class="kpi-source-btn" data-kpi-source-index="' + index + '" aria-haspopup="dialog">Sources</button>'
        : '<p class="kpi-source-empty">Sources not available</p>') +
      '</article>';
  }).join("");

  root.querySelectorAll("[data-kpi-source-index]").forEach(function (button) {
    button.addEventListener("click", function () {
      openKpiSourceModal(Number(button.dataset.kpiSourceIndex), button);
    });
  });
}

function openKpiSourceModal(index, trigger) {
  var modal = byId("kpiSourcesModal");
  var titleNode = byId("kpiSourcesKpiLabel");
  var linksNode = byId("kpiSourcesLinks");
  var closeButton = byId("kpiSourcesClose");
  if (!modal || !titleNode || !linksNode) return;

  var kpi = kpiModalState.items[index];
  if (!kpi || !Array.isArray(kpi.sources) || !kpi.sources.length) return;

  titleNode.textContent = kpi.label;
  linksNode.innerHTML = kpi.sources.map(function (source) {
    return '<a href="' + escapeHtml(source.url) + '" target="_blank" rel="noopener noreferrer">' +
      escapeHtml(source.label) + '</a>';
  }).join("");

  kpiModalState.trigger = trigger || null;
  modal.hidden = false;
  requestAnimationFrame(function () { modal.classList.add("open"); });
  document.body.classList.add("kpi-modal-open");
  if (closeButton) closeButton.focus();
}

function closeKpiSourceModal() {
  var modal = byId("kpiSourcesModal");
  if (!modal || modal.hidden) return;
  modal.classList.remove("open");
  modal.hidden = true;
  document.body.classList.remove("kpi-modal-open");
  if (kpiModalState.trigger) kpiModalState.trigger.focus();
  kpiModalState.trigger = null;
}

function initKpiSourceModal() {
  var modal = byId("kpiSourcesModal");
  var closeButton = byId("kpiSourcesClose");
  if (!modal || !closeButton) return;

  closeButton.addEventListener("click", closeKpiSourceModal);
  modal.addEventListener("click", function (event) {
    if (event.target instanceof HTMLElement && event.target.dataset.closeModal === "true") {
      closeKpiSourceModal();
    }
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeKpiSourceModal();
  });
}

/* ── Source rendering ── */
function renderSources(sources) {
  if (!sources || !sources.length) return "";
  return '<div class="sources">' +
    '<h4>Sources</h4>' +
    '<div class="source-list">' +
    sources.map(function (source) {
      return '<a href="' + escapeHtml(source.url) + '" target="_blank" rel="noopener noreferrer">' +
        escapeHtml(source.label) + '</a>';
    }).join("") +
    '</div></div>';
}

/* ── Chart rendering via Chart.js ── */
var chartInstances = [];

function renderChartJs(chartConfig, canvasId) {
  var canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === "undefined") return;

  var data = chartConfig.data || { labels: [], datasets: [] };
  applyDefaultColors(data.datasets || []);

  /* For pie/doughnut/polarArea, apply palette to first dataset's backgroundColor if not set */
  var pieTypes = ["pie", "doughnut", "polarArea"];
  if (pieTypes.indexOf(chartConfig.type) !== -1 && data.datasets.length > 0) {
    var ds = data.datasets[0];
    if (!chartConfig.data.datasets[0].backgroundColor) {
      ds.backgroundColor = (data.labels || []).map(function (_, i) {
        return PALETTE[i % PALETTE.length] + "cc";
      });
      ds.borderColor = (data.labels || []).map(function (_, i) {
        return PALETTE[i % PALETTE.length];
      });
      ds.borderWidth = 2;
    }
  }

  /* Default scale styling for cartesian charts */
  var defaultOptions = {};
  if (pieTypes.indexOf(chartConfig.type) === -1 && chartConfig.type !== "radar") {
    defaultOptions = {
      scales: {
        x: {
          ticks: { font: { family: "'DM Mono', monospace", size: 10 } },
          grid: { color: "rgba(31, 42, 64, 0.5)" }
        },
        y: {
          ticks: { font: { family: "'DM Mono', monospace", size: 10 } },
          grid: { color: "rgba(31, 42, 64, 0.5)" }
        }
      }
    };
  }

  /* Deep merge user options over defaults */
  var mergedOptions = deepMerge(defaultOptions, chartConfig.options || {});

  var instance = new Chart(canvas, {
    type: chartConfig.type,
    data: data,
    options: mergedOptions
  });
  chartInstances.push(instance);
}

function deepMerge(target, source) {
  var result = {};
  var key;
  for (key in target) {
    if (target.hasOwnProperty(key)) result[key] = target[key];
  }
  for (key in source) {
    if (source.hasOwnProperty(key)) {
      if (source[key] && typeof source[key] === "object" && !Array.isArray(source[key]) &&
          result[key] && typeof result[key] === "object" && !Array.isArray(result[key])) {
        result[key] = deepMerge(result[key], source[key]);
      } else {
        result[key] = source[key];
      }
    }
  }
  return result;
}

/* ── Section rendering ── */
var chartCounter = 0;

function renderSections(sections) {
  var root = byId("sectionsRoot");
  root.innerHTML = sections.map(function (section) {
    var chartsHtml = (section.charts || []).map(function (chart) {
      var cid = "chart-" + (chartCounter++);
      return '<article class="chart-card ' + (chart.layout === "wide" ? "chart-card-wide" : "") + '">' +
        '<h3>' + escapeHtml(chart.title) + '</h3>' +
        (chart.subtitle ? '<p class="chart-sub">' + escapeHtml(chart.subtitle) + '</p>' : '') +
        '<div class="chart-stage"><canvas id="' + cid + '" data-chart-config=\'' + JSON.stringify(chart).replace(/'/g, "&#39;") + '\'></canvas></div>' +
        (chart.baseline ? '<p class="baseline-note">' + escapeHtml(chart.baseline) + '</p>' : '') +
        '</article>';
    }).join("");

    return '<section class="section-block" id="' + escapeHtml(section.id) + '">' +
      '<div class="section-top">' +
        '<h2>' + escapeHtml(section.title) + '</h2>' +
        '<div class="section-tag">' + escapeHtml(section.tag) + '</div>' +
      '</div>' +
      '<div class="section-text">' +
        (section.text || []).map(function (p) { return '<p>' + p + '</p>'; }).join("") +
      '</div>' +
      '<div class="charts-grid">' + chartsHtml + '</div>' +
      renderSources(section.sources || []) +
      '</section>';
  }).join("");

  /* Initialize Chart.js instances */
  root.querySelectorAll("canvas[data-chart-config]").forEach(function (canvas) {
    try {
      var config = JSON.parse(canvas.dataset.chartConfig);
      renderChartJs(config, canvas.id);
    } catch (e) {
      /* ignore invalid config */
    }
  });
}

/* ── Init ── */
initKpiSourceModal();

fetch("data/metrics.json")
  .then(function (response) { return response.json(); })
  .then(function (data) {
    byId("pageTitle").textContent = data.meta.title;
    byId("pageSubtitle").textContent = data.meta.subtitle;
    byId("periodMeta").textContent = "Period: " + data.meta.period;
    byId("methodNote").textContent = data.meta.method_note;
    byId("kpiTitle").textContent = data.ui.kpi_title;
    byId("kpiSubtitle").textContent = data.ui.kpi_subtitle;
    byId("footerLinkLabel").textContent = data.ui.footer_link_label;

    renderKpis(data.kpis || []);
    renderSections(data.sections || []);

    /* Deep-link from global search */
    var gsParam = new URLSearchParams(window.location.search).get("search");
    if (gsParam) {
      setTimeout(function () {
        var el = document.getElementById(gsParam);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 100);
    }
  })
  .catch(function (error) {
    byId("sectionsRoot").innerHTML =
      '<section class="section-block"><h2>Data Load Error</h2><p>' + error.message + '</p></section>';
  });
