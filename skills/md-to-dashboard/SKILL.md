---
name: md-to-dashboard
description: "Generate interactive dashboard sections from markdown (.md) or Excel (.xlsx) files. Creates dark-theme static HTML dashboards with Chart.js interactive charts, KPI strips, source links, and global search. Use when: (1) converting data/research markdown or spreadsheets into visual dashboards, (2) initializing a new static dashboard project from scratch, (3) adding a new section to an existing dashboard site. Triggers on: 'create a dashboard', 'generate a section', 'md to dashboard', 'xlsx to dashboard', 'init dashboard', 'visualize this data as a dashboard', or when a .md/.xlsx file is provided with instructions to create a dashboard or report section."
---

# md-to-dashboard

Convert `.md` or `.xlsx` files into interactive dashboard sections. Dark-theme design system, Chart.js charts, KPI strips, source links, Cmd+K search. Pure static HTML — no build step, no framework.

## Workflow

```
Is the target folder empty (no index.html)?
├─ YES → Init Mode (scaffold project, then Section Mode)
└─ NO  → Section Mode (generate section from input file)
```

## Init Mode

When the target project directory has no `index.html` at the root:

1. Copy all files from this skill's `assets/scaffold/` to the target directory
2. Customize `index.html`: update `<title>`, `<h1>`, and `<p>` description based on user context (or keep generic "Research Dashboards")
3. Confirm structure: `index.html`, `shared/` (base.css, global-search.css, global-search.js, favicon.svg), `sections/manifest.json`
4. Tell the user: run `python3 -m http.server` to verify
5. Proceed to Section Mode for the actual content

## Section Mode

### Step 1: Analyze Input

**If `.md` file:**
- Read the file directly
- Identify: headings, tables, data points, percentages, time series, bullet lists, source URLs
- Build a mental model: topic, 4-8 KPIs, 3-6 content sections, chart-worthy data

**If `.xlsx` file:**
- First run: `python3 <skill-path>/scripts/parse_xlsx.py <file.xlsx> --summary`
- Review the sheet overview (names, row counts, headers, column types)
- Decide which sheets are relevant
- Then run: `python3 <skill-path>/scripts/parse_xlsx.py <file.xlsx> --sheets "Sheet1,Sheet3"` (or without --sheets for all)
- Use the structured JSON output to extract KPIs, sections, and chart data

### Step 2: Choose Chart Types

Read `references/chart-types.md` for full catalog. Quick rules:

| Data Shape | Chart Type |
|---|---|
| Categories + values | `bar` (horizontal: `indexAxis: "y"`) |
| Time series | `line` |
| Absolute + percentage over time | `bar` + `line` mixed (dual axis) |
| Market share / composition | `doughnut` (max 6-8 slices) |
| Multi-dimensional comparison | `radar` |
| Two-variable correlation | `scatter` |
| Three variables (x, y, size) | `bubble` |

- For 2 data points: skip chart, use KPI cards instead
- For >8 categories: use horizontal bar, not pie/doughnut

### Step 3: Generate metrics.json

Read `references/metrics-schema.md` for full schema. Build the JSON:

```json
{
  "meta": {
    "title": "Section Title",
    "subtitle": "One-line summary",
    "period": "Date range",
    "method_note": "Data source description"
  },
  "ui": {
    "kpi_title": "Key Metrics",
    "kpi_subtitle": "At-a-glance summary",
    "footer_link_label": "Back to dashboard index"
  },
  "kpis": [
    {
      "label": "Metric Name",
      "value": "42%",
      "note": "Base: total X. Calculation method.",
      "sources": [{ "label": "Source", "url": "https://..." }]
    }
  ],
  "sections": [
    {
      "id": "kebab-case-id",
      "title": "Section Title",
      "tag": "Short descriptor",
      "text": ["Paragraph 1...", "Paragraph 2..."],
      "charts": [
        {
          "type": "bar",
          "title": "Chart Title",
          "data": {
            "labels": ["A", "B"],
            "datasets": [{ "label": "Series", "data": [10, 20] }]
          },
          "baseline": "Reference note"
        }
      ],
      "sources": [{ "label": "Source", "url": "https://..." }]
    }
  ]
}
```

Chart `data` and `options` fields map directly to Chart.js API. The renderer applies dark-theme defaults (colors, grid, tooltips) then merges any custom `options`.

### Step 4: Generate Section Files

1. Choose a `section-id` (kebab-case slug from title)
2. Create `sections/{section-id}/` directory
3. Copy `assets/section-template/index.html` → replace placeholders:
   - `{{SECTION_TITLE}}` → page title
   - `{{EYEBROW_TEXT}}` → short context label
   - `{{NAV_LINKS}}` → generate from manifest (see Step 6)
4. Copy `assets/section-template/app.js` → **no modifications needed** (universal renderer)
5. Copy `assets/section-template/styles.css` → **no modifications needed**
6. Create `sections/{section-id}/data/` directory
7. Write `metrics.json` into it

### Step 5: Update Landing Page

Read root `index.html`. The landing page loads `sections/manifest.json` dynamically — no HTML edit needed. Just update the manifest (Step 6).

### Step 6: Update manifest.json

Read `sections/manifest.json`. Add a new entry:

```json
{
  "id": "section-id",
  "label": "Section Title",
  "tag": "Category Tag",
  "description": "Brief description for the report card",
  "meta": "Period or metadata string",
  "dataFile": "data/metrics.json"
}
```

Write the updated manifest.

### Step 7: Update Navigation

For each section directory in `sections/` that has an `index.html`:
1. Read `sections/manifest.json` to get all section IDs and labels
2. Generate nav link HTML for each section
3. Replace `{{NAV_LINKS}}` in the new section's `index.html`
4. Also update all existing sections' nav links to include the new section
5. Set `aria-current="page"` on the current section's link in each file

Nav link format:
```html
<a class="global-nav-link" href="../{section-id}/">Label</a>
<a class="global-nav-link" href="../{section-id}/" aria-current="page">Current</a>
```

### Step 8: Verify

1. Validate `metrics.json` is valid JSON (parse it)
2. Verify all referenced files exist
3. Tell user: `python3 -m http.server` then open the section URL

## Resources

- **`references/metrics-schema.md`** — Full JSON schema with all field types and examples
- **`references/chart-types.md`** — Chart.js type catalog, selection heuristics, config patterns, dark-theme colors
- **`references/design-system.md`** — CSS variables, fonts, layout, component anatomy, breakpoints
- **`assets/scaffold/`** — Project scaffold (landing page, shared CSS/JS/favicon, empty manifest)
- **`assets/section-template/`** — Section boilerplate (HTML with placeholders, universal Chart.js app.js, styles)
- **`assets/examples/`** — Sample `.md` and `.xlsx` (made-up coffee shop sales) to try the skill
- **`scripts/parse_xlsx.py`** — XLSX parser with `--summary` and `--sheets` flags
