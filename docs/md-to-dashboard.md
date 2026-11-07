# md-to-dashboard

Turns a Markdown or Excel file into an interactive section of a static dashboard site. Dark theme, KPI strip, Chart.js charts, source links on every number, Cmd+K search across sections. Plain HTML, CSS and JS: no build step, no framework.

```bash
npx skills add francescofioredev/agent-skills --skill md-to-dashboard
```

## When it triggers

"Create a dashboard", "md to dashboard", "xlsx to dashboard", "add a section", "init dashboard", or a `.md` / `.xlsx` file handed over with a request to visualise it.

## How it works

1. **Init mode**, when the target folder has no `index.html`: copies the scaffold (landing page, shared CSS/JS, favicon, empty `sections/manifest.json`).
2. **Section mode**:
   - reads the input; for Excel it first runs `scripts/parse_xlsx.py --summary`, then extracts the relevant sheets as JSON;
   - picks chart types from the data shape (time series → line, composition → doughnut up to 6-8 slices, more than 8 categories → horizontal bar, 2 data points → KPI cards instead of a chart);
   - writes `sections/<id>/data/metrics.json` (meta, KPIs with notes and sources, sections with text and Chart.js configs);
   - copies the universal renderer, adds the section to the manifest and updates the navigation in every section.
3. **Verify**: valid JSON, all files present, then `python3 -m http.server` to view it.

The renderer applies the dark-theme defaults and merges any Chart.js `options` from the JSON, so a section is data only.

## Files

| Path | Role |
|---|---|
| `assets/scaffold/` | Landing page, shared styles, global search, favicon |
| `assets/section-template/` | Section HTML with placeholders, universal `app.js` renderer, styles |
| `references/metrics-schema.md` | Full schema of `metrics.json` |
| `references/chart-types.md` | Chart catalog, selection rules, colour defaults |
| `references/design-system.md` | CSS variables, fonts, layout, breakpoints |
| `scripts/parse_xlsx.py` | Excel reader with `--summary` and `--sheets` |

## Requirements

- Python 3 to serve the site and parse Excel; `pip install openpyxl` for `.xlsx` input.
- A browser. Chart.js loads from jsDelivr.
