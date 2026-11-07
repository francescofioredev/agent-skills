# MCP App Widget Constraints

UI constraints specific to MCP App widgets that `ui-ux-pro-max` does not cover.
Apply these when generating the PRD's Design Direction and during widget implementation.

## Viewport

- Widgets render inside an iframe, typically **400-600px wide**
- Height auto-sizes via `McpUseProvider autoSize` — never set fixed heights
- Single-column layout preferred; use CSS grid with `minmax()` for wider viewports
- Handle overflow with scroll inside sections, not on the whole widget

## Navigation

- **No page navigation** — widgets are single-view
- Use tabs, accordions, or collapsible sections for multi-section content
- Never use routing, anchor links, or page transitions

## Theming

- Light/dark mode is **required** via `useWidgetTheme()`
- Design for both modes from Step 1 — not as a later add-on
- Use theme tokens for all colors — no hardcoded hex values in components

## The 3-Second Rule

User must understand what the widget shows within 3 seconds of rendering:
- Lead with the most important data, not chrome or decoration
- Use clear headings and visual hierarchy
- Avoid loading spinners longer than 1 second for mock data

## Reference ext-apps Examples

Use these as inspiration when choosing widget patterns:

| Example | Pattern | Good For |
|---------|---------|----------|
| **budget-allocator** | Sliders + donut chart | Allocation, distribution, proportional data |
| **scenario-modeler** | Interactive controls + live preview | What-if analysis, configurators, calculators |
| **customer-segmentation** | Data cards + filters | Browsing, categorization, filtered lists |
| **cohort-heatmap** | Color-coded grid | Time-series comparison, matrix data, schedules |

## Layout Tips

- **Cards**: Use consistent padding (16-20px), rounded corners (8-12px)
- **Tables**: Constrain to viewport width, use horizontal scroll if needed
- **Charts**: Keep simple — bar/line/donut. Skip complex 3D or animated charts
- **Forms**: Stack vertically, full-width inputs. No multi-column form layouts
- **Buttons**: Full-width primary action at bottom, secondary actions smaller
