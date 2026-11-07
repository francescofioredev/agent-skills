# Chart Types Reference

Interactive charts rendered via Chart.js (CDN, no build step). The universal `app.js` applies dark-theme defaults automatically.

## Chart Type Selection Heuristics

Analyze the data shape and pick the best chart type:

| Data Shape | Chart Type | Example |
|---|---|---|
| Categories with numeric values | `bar` | Revenue by country, counts by category |
| Rankings or comparisons | `bar` (horizontal: `indexAxis: "y"`) | Market share ranking |
| Time series (single metric) | `line` | Revenue over years |
| Time series (absolute + %) | `bar` + `line` mixed | Volume bars + rate line |
| Composition / market share | `doughnut` or `pie` | Market share split (max 6-8 slices) |
| Multi-dimensional profile | `radar` | Company scored across 5+ dimensions |
| Correlation of two variables | `scatter` | Funding vs revenue |
| Three variables (x, y, size) | `bubble` | Country: GDP vs growth vs population |
| Magnitude comparison (circular) | `polarArea` | Segment sizes on radial scale |

**Rules of thumb:**
- Prefer `doughnut` over `pie` (cleaner, donut hole can show total)
- For >8 categories, use horizontal `bar` instead of `doughnut`
- For 2 data points, skip charts entirely — use KPI cards
- For mixed bar+line, always put bars on left Y-axis, line on right Y-axis
- Time series with >10 points: prefer `line`; with <6 points: `bar` may be clearer

## Dark Theme Defaults

The `app.js` renderer applies these defaults via `Chart.defaults`:

```js
Chart.defaults.color = '#6b7a9a';           // --muted for labels
Chart.defaults.borderColor = '#1f2a40';      // --border for grid
Chart.defaults.font.family = "'Outfit', sans-serif";

// Tooltip
Chart.defaults.plugins.tooltip.backgroundColor = '#111520';
Chart.defaults.plugins.tooltip.borderColor = '#1f2a40';
Chart.defaults.plugins.tooltip.borderWidth = 1;
Chart.defaults.plugins.tooltip.titleFont = { family: "'DM Mono', monospace", size: 11 };
Chart.defaults.plugins.tooltip.bodyFont = { family: "'Outfit', sans-serif", size: 13 };

// Legend
Chart.defaults.plugins.legend.labels.font = { family: "'DM Mono', monospace", size: 11 };
```

## Color Palette

Default dataset colors (cycle in order):

```
#00d4aa  (teal / accent)
#6c8fff  (blue / accent3)
#f59e3f  (orange / accent2)
#a78bfa  (purple)
#ff4d6d  (red)
#22d97b  (green)
#fbbf24  (yellow)
```

For `doughnut`/`pie`, use the above as `backgroundColor` array on the dataset.

## Chart Type Details

### `bar`

```json
{
  "type": "bar",
  "data": {
    "labels": ["Italy", "Germany", "France"],
    "datasets": [{ "label": "Volume (EUR B)", "data": [168, 210, 185] }]
  }
}
```

For horizontal bars, add `"options": { "indexAxis": "y" }`.

### `line`

```json
{
  "type": "line",
  "data": {
    "labels": ["2020", "2021", "2022", "2023"],
    "datasets": [{ "label": "NPL Ratio (%)", "data": [4.2, 3.8, 3.1, 2.7] }]
  }
}
```

### Mixed (bar + line, dual axis)

```json
{
  "type": "bar",
  "data": {
    "labels": ["2020", "2021", "2022"],
    "datasets": [
      { "label": "Loans (EUR B)", "data": [259, 276, 277] },
      { "label": "SME Share (%)", "data": [26, 28, 28], "type": "line", "yAxisID": "y1" }
    ]
  },
  "options": {
    "scales": {
      "y": { "title": { "display": true, "text": "EUR B" } },
      "y1": { "position": "right", "title": { "display": true, "text": "%" }, "grid": { "drawOnChartArea": false } }
    }
  }
}
```

### `doughnut` / `pie`

```json
{
  "type": "doughnut",
  "data": {
    "labels": ["Banks", "Fintech", "P2P", "Other"],
    "datasets": [{
      "data": [85, 8, 4, 3],
      "backgroundColor": ["#00d4aa", "#6c8fff", "#f59e3f", "#a78bfa"]
    }]
  }
}
```

### `radar`

```json
{
  "type": "radar",
  "data": {
    "labels": ["Tech", "Compliance", "UX", "Pricing", "Coverage"],
    "datasets": [
      { "label": "Company A", "data": [8, 6, 9, 7, 5] },
      { "label": "Company B", "data": [5, 9, 6, 8, 7] }
    ]
  }
}
```

### `scatter`

```json
{
  "type": "scatter",
  "data": {
    "datasets": [{
      "label": "Funding vs Revenue",
      "data": [
        { "x": 10, "y": 5 },
        { "x": 25, "y": 12 },
        { "x": 50, "y": 30 }
      ]
    }]
  },
  "options": {
    "scales": {
      "x": { "title": { "display": true, "text": "Funding (EUR M)" } },
      "y": { "title": { "display": true, "text": "Revenue (EUR M)" } }
    }
  }
}
```

### `polarArea`

```json
{
  "type": "polarArea",
  "data": {
    "labels": ["Lending", "Payments", "Insurance", "Wealth"],
    "datasets": [{
      "data": [45, 30, 15, 10],
      "backgroundColor": ["#00d4aa88", "#6c8fff88", "#f59e3f88", "#a78bfa88"]
    }]
  }
}
```

### `bubble`

```json
{
  "type": "bubble",
  "data": {
    "datasets": [{
      "label": "Markets",
      "data": [
        { "x": 2.5, "y": 65, "r": 15 },
        { "x": 4.0, "y": 80, "r": 25 },
        { "x": 1.5, "y": 45, "r": 10 }
      ]
    }]
  }
}
```

`r` = bubble radius in pixels.
