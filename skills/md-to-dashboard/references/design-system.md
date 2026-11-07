# Design System Reference

## CSS Custom Properties

```css
:root {
  --bg: #0a0d14;        /* Page background */
  --surface: #111520;    /* Card/panel background */
  --surface2: #161c2d;   /* Elevated surface / hover */
  --border: #1f2a40;     /* Borders, dividers */
  --text: #e8ecf4;       /* Primary text */
  --muted: #6b7a9a;      /* Secondary text, labels */
  --accent: #00d4aa;     /* Teal — primary accent */
  --accent2: #f59e3f;    /* Orange — secondary accent */
  --accent3: #6c8fff;    /* Blue — tertiary accent, links */
  --red: #ff4d6d;        /* Error, danger, decline */
  --green: #22d97b;      /* Success, growth */
  --yellow: #fbbf24;     /* Warning, caution */
  --purple: #a78bfa;     /* Supplementary */
}
```

## Typography

Google Fonts import:
```
https://fonts.googleapis.com/css2?family=DM+Serif+Display:ital@0;1&family=DM+Mono:wght@400;500&family=Outfit:wght@300;400;500;600;700&display=swap
```

| Role | Font | Usage |
|---|---|---|
| Headings | DM Serif Display | h1, h2, chart titles, KPI values |
| Labels | DM Mono | eyebrow tags, pill badges, nav links, source buttons |
| Body | Outfit | Paragraphs, UI text, tooltips |

## Layout

- `max-width: 1400px; margin: 0 auto`
- Padding: `clamp(16px, 4vw, 64px)` horizontal
- Grid noise background via `body::before` (subtle teal grid lines)
- Sections stack vertically with `gap: 20px`

## Component Patterns

### KPI Card
```
.kpi-card — 1px border, gradient bg, 18px padding
  h3 — DM Mono, 10px, uppercase, --muted
  .value — DM Serif Display, 34px
  .note — 12px, --muted
  .kpi-source-btn — pill button, --accent3
```

### Section Block
```
.section-block — --surface bg, 1px border, 6px radius, 18px padding
  .section-top — flex, h2 + .section-tag pill
  .section-text — grid of <p> paragraphs
  .charts-grid — 2-column grid (1-col on mobile)
  .sources — border-top, pill links in --accent3
```

### Chart Card
```
.chart-card — subtle bg, 1px border, 6px radius
  h3 — DM Serif Display, 22px
  .chart-sub — 13px, --muted
  .chart-stage — canvas container, dark gradient bg
  .baseline-note — DM Mono, 10px, --accent2
```

### Global Navigation
```
.global-nav — sticky, rounded pill bar, blurred bg
  .global-nav-home — highlighted home link
  .global-nav-link — section links, [aria-current="page"] highlighted
```

## Responsive Breakpoints

| Breakpoint | Changes |
|---|---|
| `920px` | Nav stacks vertically |
| `980px` | Charts grid → single column |
| `768px` | Mobile search modal, nav pills minimal |
| `760px` | KPI grid → 2 columns, section blocks smaller padding |
| `520px` | KPI grid → 1 column |

## Animations

```css
@keyframes fadeUp {
  from { opacity: 0; transform: translateY(20px); }
  to { opacity: 1; transform: translateY(0); }
}
.anim { animation: fadeUp 0.5s ease both; }
.anim-1 through .anim-5 — staggered delays (0.1s - 0.5s)
```
