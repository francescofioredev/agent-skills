# md-to-dashboard

Turns a Markdown or Excel file into an interactive section of a static dashboard site. Dark theme, KPI strip, Chart.js charts, source links on every number, Cmd+K search across sections. Plain HTML, CSS and JS: no build step, no framework.

It is for anyone who has a report, a research note or a spreadsheet and wants a shareable page of charts without setting up a BI tool.

## Why use it

A BI tool or a notebook gives you more power, but you must load the data, build the charts and host the result. This skill gives you a folder of plain HTML you can open or push to any static host. The output is data only (`metrics.json` per section), so you can edit numbers by hand later. Every KPI carries a source link, and chart types follow rules from the data shape instead of taste.

Plain prompting can produce a one-off chart page too, but each run invents its own layout. Here every section shares one renderer and one design system, so a second and third section match the first.

## When not to use it

- **Live or large data.** It renders what is in the JSON. There is no refresh, no query layer and no filtering beyond the Cmd+K search.
- **Light theme or heavy branding.** The theme is dark and set in `references/design-system.md`. Changing it means editing the CSS.
- **Dashboards that need interactivity** (drill-down, cross-filtering, user input). Use a BI tool.
- **Offline use.** Chart.js loads from the jsDelivr CDN and the fonts from Google Fonts, so viewing needs network access. To go offline, download `chart.umd.min.js` and point the `<script>` tag in each section's `index.html` at the local copy.

## Requirements

- Python 3.8 or newer (macOS and Linux have it; check with `python3 --version`).
- For `.xlsx` input only: `pip install openpyxl` (tested with 3.1.5). On a system Python that blocks pip, use a virtual environment: `python3 -m venv .venv && .venv/bin/pip install openpyxl`, then call `.venv/bin/python` for the parser.
- A browser with network access (Chart.js and fonts load from CDNs).
- Claude Code or another agent that reads skills. The agent does the layout work; the parser is the only script.

## Install

Project scope:

```bash
npx skills add francescofioredev/agent-skills --skill md-to-dashboard -a claude-code
```

This copies the skill to `.claude/skills/md-to-dashboard/` in the current folder. Without `-a` the CLI asks which agents to install for; add `-y` to skip its confirmation prompts. It also writes a `skills-lock.json` in the folder, which you can commit or ignore. Add `-g` to install for every project instead.

## Worked example

The skill ships a small sample: `assets/examples/coffee-shop-sales.md` and the same data as `coffee-shop-sales.xlsx` (made-up numbers, two sheets: `Monthly`, `Products`). From an empty working folder, with the skill installed, ask Claude Code:

```text
Use md-to-dashboard on .claude/skills/md-to-dashboard/assets/examples/coffee-shop-sales.md.
Put the dashboard in ./coffee-dashboard.
```

You get:

- `coffee-dashboard/index.html` and `shared/`: the landing page, with one card per section.
- `coffee-dashboard/sections/<id>/`: `index.html`, `app.js`, `styles.css` and `data/metrics.json` with the KPIs (from the `.md`: revenue, orders, average order, repeat share; the `.xlsx` has the monthly and product tables only, so the agent derives totals and has no repeat share) and charts (a line or bar chart for monthly revenue, a doughnut for product mix).
- `coffee-dashboard/sections/manifest.json` listing the section.

View it:

```bash
cd coffee-dashboard
python3 -m http.server 8000
```

Open `http://localhost:8000`. Use a server, not a double-click on `index.html`: the pages load the JSON with `fetch`, which browsers block on `file://`.

For Excel, use the `.xlsx` file in the prompt instead. The agent first runs `python3 .claude/skills/md-to-dashboard/scripts/parse_xlsx.py <file> --summary` to see the sheets, then reads the ones it needs. To add a second section later, run the skill again against the same folder: it detects the existing `index.html`, adds a section and updates the navigation of all sections.

## Files

| Path | Role |
|---|---|
| `assets/scaffold/` | Landing page, shared styles, global search, favicon |
| `assets/section-template/` | Section HTML with placeholders, universal `app.js` renderer, styles |
| `assets/examples/` | Sample `.md` and `.xlsx` to try it |
| `references/metrics-schema.md` | Full schema of `metrics.json` |
| `references/chart-types.md` | Chart catalog, selection rules, colour defaults |
| `references/design-system.md` | CSS variables, fonts, layout, breakpoints |
| `scripts/parse_xlsx.py` | Excel reader with `--summary` and `--sheets` |

## How it works

1. **Init mode**, when the target folder has no `index.html`: copies the scaffold.
2. **Section mode**: reads the input, picks chart types from the data shape (time series to line, composition to doughnut up to 6-8 slices, more than 8 categories to horizontal bar, 2 data points to KPI cards), writes `sections/<id>/data/metrics.json`, copies the renderer, adds the section to the manifest and updates the navigation.
3. **Verify**: valid JSON, all files present, then the local server.

The renderer applies the dark-theme defaults and merges any Chart.js `options` from the JSON, so a section is data only. To change a number, edit `metrics.json` and reload.

## Troubleshooting

- **`openpyxl is not installed`.** Install it as above. The error is printed as JSON on stdout, so a failed run looks like `{"error": ...}` rather than a traceback.
- **Blank page or empty cards.** You opened the file directly. Serve the folder with `python3 -m http.server`.
- **Charts missing, text fine.** The jsDelivr CDN is blocked or you are offline.
- **A new section is missing from the old sections' menu.** Ask the agent to refresh the navigation links in every section.

## Update and uninstall

```bash
npx skills update md-to-dashboard
npx skills remove md-to-dashboard
```

Add `-g` for a global install. Dashboards you generated are plain files and keep working without the skill.
