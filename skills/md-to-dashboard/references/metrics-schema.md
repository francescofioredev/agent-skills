# metrics.json Schema Reference

Each section's data lives in `sections/{section-id}/data/metrics.json`.

## Top-Level Structure

```json
{
  "meta": { ... },
  "ui": { ... },
  "kpis": [ ... ],
  "sections": [ ... ]
}
```

## `meta` Object (required)

| Field | Type | Description |
|---|---|---|
| `title` | string | Page heading (rendered in `<h1>`) |
| `subtitle` | string | One-line summary below the title |
| `period` | string | Human-readable date range (e.g. "2020-2025") |
| `method_note` | string | Methodology disclosure shown in footer |

## `ui` Object (required)

| Field | Type | Description |
|---|---|---|
| `kpi_title` | string | Heading above the KPI strip |
| `kpi_subtitle` | string | Subheading for the KPI strip |
| `footer_link_label` | string | Text for the back-to-home link in footer |

## `kpis` Array (required, 4-8 items recommended)

Each item:

```json
{
  "label": "Metric name",
  "value": "42%",
  "note": "Explanation of the baseline/calculation",
  "sources": [
    { "label": "Source name", "url": "https://..." }
  ]
}
```

- `value` is a **string** (can include units, ranges, symbols)
- `sources` is optional — if missing, "Sources not available" is shown

## `sections` Array (required, 3-6 items recommended)

Each item:

```json
{
  "id": "kebab-case-id",
  "title": "Section Title",
  "tag": "Short descriptor shown as a pill badge",
  "text": [
    "First paragraph of analysis...",
    "Second paragraph..."
  ],
  "charts": [ ... ],
  "sources": [
    { "label": "Source name", "url": "https://..." }
  ]
}
```

- `id` must be unique, kebab-case — used for deep-linking and DOM `id`
- `text` is an array of paragraph strings
- `charts` and `sources` are optional arrays

## Chart Object

Each chart maps to a Chart.js configuration:

```json
{
  "type": "bar",
  "title": "Chart Title",
  "subtitle": "Optional description",
  "layout": "wide",
  "data": {
    "labels": ["A", "B", "C"],
    "datasets": [
      {
        "label": "Series 1",
        "data": [10, 20, 30]
      }
    ]
  },
  "options": {}
}
```

### Fields

| Field | Type | Required | Description |
|---|---|---|---|
| `type` | string | yes | Chart.js type: `bar`, `line`, `pie`, `doughnut`, `radar`, `scatter`, `polarArea`, `bubble` |
| `title` | string | yes | Displayed above the chart |
| `subtitle` | string | no | Additional context |
| `layout` | string | no | `"wide"` for full-width (spans 2 columns) |
| `data` | object | yes | Chart.js `data` config — `labels` + `datasets` |
| `options` | object | no | Chart.js `options` overrides (merged with dark-theme defaults) |
| `baseline` | string | no | Reference note displayed below the chart |

### Dataset Fields (within `data.datasets[]`)

| Field | Type | Description |
|---|---|---|
| `label` | string | Legend label for this series |
| `data` | array | Data values (numbers, or `{x,y}` objects for scatter) |
| `backgroundColor` | string/array | Override bar/slice colors |
| `borderColor` | string | Override line/border color |
| `yAxisID` | string | For mixed charts: `"y"` (left) or `"y1"` (right) |
| `type` | string | For mixed charts: override type per dataset (e.g. `"line"` in a bar chart) |

### Mixed Chart (bar + line)

Use `type: "bar"` at chart level. Add a line dataset with `type: "line"` and `yAxisID: "y1"`:

```json
{
  "type": "bar",
  "data": {
    "labels": ["2020", "2021", "2022"],
    "datasets": [
      { "label": "Volume (EUR B)", "data": [100, 120, 150] },
      { "label": "Share (%)", "data": [25, 28, 30], "type": "line", "yAxisID": "y1" }
    ]
  },
  "options": {
    "scales": {
      "y1": { "position": "right", "grid": { "drawOnChartArea": false } }
    }
  }
}
```

## Complete Example

See `assets/section-template/` for a working section that renders from this schema, or refer to any generated section's `data/metrics.json`.
