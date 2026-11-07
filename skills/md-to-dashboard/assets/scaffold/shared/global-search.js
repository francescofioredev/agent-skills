/* Global Search (Cmd+K)
   Manifest-based: reads sections/manifest.json to discover sections,
   then fetches each section's data/metrics.json to build the search index.
   Self-contained IIFE. No external dependencies.
*/
(function () {
  "use strict";

  /* Path detection */
  var scripts = document.querySelectorAll("script[src]");
  var basePath = "";
  for (var i = 0; i < scripts.length; i++) {
    var src = scripts[i].getAttribute("src") || "";
    if (src.indexOf("global-search.js") !== -1) {
      basePath = src.replace("global-search.js", "").replace(/shared\/?$/, "");
      break;
    }
  }
  function resolve(rel) { return basePath + rel; }

  /* State */
  var overlay = null;
  var input = null;
  var resultsEl = null;
  var index = null;
  var loading = false;
  var activeIdx = -1;
  var visibleResults = [];
  var debounceTimer = null;

  var searchIcon = '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';

  /* Inject trigger button */
  function injectTrigger() {
    var isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || "");
    var kbdText = isMac ? "\u2318K" : "Ctrl K";
    var btn = document.createElement("button");
    btn.className = "gs-trigger";
    btn.setAttribute("aria-label", "Search across all sections");
    btn.innerHTML = searchIcon + '<span>Search</span><kbd>' + kbdText + '</kbd>';
    btn.addEventListener("click", openModal);

    var nav = document.querySelector(".global-nav");
    if (nav) {
      nav.appendChild(btn);
    } else {
      var header = document.querySelector("header");
      if (header) {
        btn.style.marginTop = "16px";
        header.appendChild(btn);
      }
    }
  }

  /* Build modal HTML */
  function buildModal() {
    overlay = document.createElement("div");
    overlay.className = "gs-overlay";
    overlay.innerHTML =
      '<div class="gs-modal">' +
        '<div class="gs-input-row">' +
          searchIcon +
          '<input class="gs-input" type="text" placeholder="Search across all sections\u2026" autocomplete="off" />' +
          '<span class="gs-esc">Esc</span>' +
        '</div>' +
        '<div class="gs-results"></div>' +
      '</div>';
    document.body.appendChild(overlay);

    input = overlay.querySelector(".gs-input");
    resultsEl = overlay.querySelector(".gs-results");

    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closeModal();
    });
    overlay.querySelector(".gs-esc").addEventListener("click", closeModal);
    input.addEventListener("input", function () {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(runSearch, 150);
    });
    input.addEventListener("keydown", handleKeydown);
  }

  /* Open / Close */
  function openModal() {
    if (!overlay) buildModal();
    overlay.classList.add("open");
    input.value = "";
    resultsEl.innerHTML = "";
    activeIdx = -1;
    visibleResults = [];
    input.focus();
    if (!index && !loading) loadIndex();
  }

  function closeModal() {
    if (overlay) overlay.classList.remove("open");
  }

  /* Keyboard shortcut (Cmd+K / Ctrl+K) */
  document.addEventListener("keydown", function (e) {
    if ((e.metaKey || e.ctrlKey) && e.key === "k") {
      e.preventDefault();
      if (overlay && overlay.classList.contains("open")) {
        closeModal();
      } else {
        openModal();
      }
    }
    if (e.key === "Escape" && overlay && overlay.classList.contains("open")) {
      e.preventDefault();
      closeModal();
    }
  });

  /* Load & build index from manifest */
  function loadIndex() {
    loading = true;
    resultsEl.innerHTML = '<div class="gs-loading">Loading search index\u2026</div>';

    fetch(resolve("sections/manifest.json"))
      .then(function (r) { return r.json(); })
      .then(function (manifest) {
        if (!Array.isArray(manifest) || manifest.length === 0) {
          loading = false;
          resultsEl.innerHTML = '<div class="gs-empty">No sections available</div>';
          return;
        }

        return Promise.all(
          manifest.map(function (entry) {
            var dataFile = entry.dataFile || "data/metrics.json";
            return fetch(resolve("sections/" + entry.id + "/" + dataFile))
              .then(function (r) { return r.json(); })
              .then(function (data) { return { entry: entry, data: data }; })
              .catch(function () { return { entry: entry, data: null }; });
          })
        ).then(function (results) {
          index = [];
          results.forEach(function (r) {
            if (!r.data) return;
            var entries = adaptMetrics(r.data, r.entry);
            index = index.concat(entries);
          });
          loading = false;
          resultsEl.innerHTML = "";
          if (input && input.value.trim().length > 0) runSearch();
        });
      })
      .catch(function () {
        loading = false;
        resultsEl.innerHTML = '<div class="gs-empty">Could not load search index</div>';
      });
  }

  /* Generic adapter for metrics.json */
  function adaptMetrics(data, manifestEntry) {
    var entries = [];
    var sectionId = manifestEntry.id;
    var sectionLabel = manifestEntry.label;

    /* KPIs */
    if (Array.isArray(data.kpis)) {
      data.kpis.forEach(function (k) {
        entries.push({
          name: k.label || "",
          subtitle: k.value + (k.note ? " \u00b7 " + k.note : ""),
          keywords: "",
          sectionId: sectionId,
          sectionLabel: sectionLabel,
          url: resolve("sections/" + sectionId + "/")
        });
      });
    }

    /* Sections */
    if (Array.isArray(data.sections)) {
      data.sections.forEach(function (s) {
        entries.push({
          name: s.title || "",
          subtitle: s.tag || "",
          keywords: (Array.isArray(s.text) ? s.text.join(" ") : "").slice(0, 300),
          sectionId: sectionId,
          sectionLabel: sectionLabel,
          url: resolve("sections/" + sectionId + "/?search=" + encodeURIComponent(s.id))
        });
      });
    }

    return entries;
  }

  /* Search algorithm */
  function runSearch() {
    if (!index) return;
    var raw = (input.value || "").trim().toLowerCase();
    if (!raw) {
      resultsEl.innerHTML = "";
      activeIdx = -1;
      visibleResults = [];
      return;
    }
    var tokens = raw.split(/\s+/).filter(Boolean);
    var scored = [];

    index.forEach(function (entry) {
      var nameLower = (entry.name || "").toLowerCase();
      var subLower = (entry.subtitle || "").toLowerCase();
      var kwLower = (entry.keywords || "").toLowerCase();
      var score = 0;

      tokens.forEach(function (t) {
        if (nameLower.indexOf(t) !== -1) score += 10;
        if (subLower.indexOf(t) !== -1) score += 5;
        if (kwLower.indexOf(t) !== -1) score += 2;
      });

      if (nameLower.indexOf(raw) === 0) score += 5;

      if (score > 0) {
        scored.push({ entry: entry, score: score });
      }
    });

    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.entry.name.localeCompare(b.entry.name);
    });

    scored = scored.slice(0, 30);
    renderResults(scored);
  }

  /* Render results grouped by section */
  function renderResults(scored) {
    if (scored.length === 0) {
      resultsEl.innerHTML = '<div class="gs-empty">No results found</div>';
      activeIdx = -1;
      visibleResults = [];
      return;
    }

    var groups = [];
    var groupMap = {};
    scored.forEach(function (item) {
      var key = item.entry.sectionLabel;
      if (!groupMap[key]) {
        groupMap[key] = { label: key, items: [] };
        groups.push(groupMap[key]);
      }
      groupMap[key].items.push(item.entry);
    });

    var html = "";
    visibleResults = [];
    groups.forEach(function (g) {
      html += '<div class="gs-group-header">' + esc(g.label) +
              ' <span class="gs-group-count">' + g.items.length + '</span></div>';
      g.items.forEach(function (entry) {
        var idx = visibleResults.length;
        visibleResults.push(entry);
        html += '<div class="gs-result" data-idx="' + idx + '">' +
                  '<span class="gs-result-name">' + esc(entry.name) + '</span>' +
                  '<span class="gs-result-sub">' + esc(entry.subtitle) + '</span>' +
                  '<span class="gs-result-arrow">\u2192</span>' +
                '</div>';
      });
    });

    resultsEl.innerHTML = html;
    activeIdx = -1;

    resultsEl.onclick = function (e) {
      var row = e.target.closest(".gs-result");
      if (!row) return;
      var idx = parseInt(row.getAttribute("data-idx"), 10);
      if (visibleResults[idx]) navigate(visibleResults[idx]);
    };
  }

  /* Keyboard navigation */
  function handleKeydown(e) {
    if (visibleResults.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeIdx = Math.min(activeIdx + 1, visibleResults.length - 1);
      highlightActive();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeIdx = Math.max(activeIdx - 1, 0);
      highlightActive();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIdx >= 0 && visibleResults[activeIdx]) {
        navigate(visibleResults[activeIdx]);
      }
    }
  }

  function highlightActive() {
    var rows = resultsEl.querySelectorAll(".gs-result");
    rows.forEach(function (r) { r.classList.remove("active"); });
    if (rows[activeIdx]) {
      rows[activeIdx].classList.add("active");
      rows[activeIdx].scrollIntoView({ block: "nearest" });
    }
  }

  function navigate(entry) {
    if (entry.url) window.location.href = entry.url;
  }

  function esc(str) {
    if (!str) return "";
    var d = document.createElement("div");
    d.textContent = str;
    return d.innerHTML;
  }

  /* Init */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectTrigger);
  } else {
    injectTrigger();
  }
})();
