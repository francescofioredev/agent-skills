# PRD Template

Adapt sections to the specific app — this is a flexible guide, not a rigid form.

```markdown
# {App Name} — {One-liner description}

## Overview
- **What**: {1-2 sentences describing the app}
- **Who**: {Target user and context}
- **Why MCP App**: {Why a chat + widget experience fits this use case}

## Tech Stack
- Framework: mcp-use (TypeScript)
- UI: React widgets via mcp-use/react
- Scaffold: `npx create-mcp-use-app {kebab-name} --template mcp-apps`
- Dev: `npm run dev` → Inspector at localhost:3000/mcp/inspector

## Architecture

### Project Structure
{Customize per app. Example:}
{kebab-name}/
├── index.ts              # Server: tools + mock data
├── resources/
│   └── {widget-name}/
│       ├── index.tsx      # Widget component
│       └── index.html     # Widget entry point
├── package.json
└── tsconfig.json

### State Strategy
- **Server state**: {What lives in tool handlers — e.g., items array, computed values}
- **Widget state**: {What lives in React state — e.g., selected tab, form inputs, filters}

---

## Step 1: {Widget Name} (display-only)

**Goal**: Render a read-only widget that displays {thing}. Validates the full stack end-to-end.

### Tools

| Tool | Description | Returns |
|------|-------------|---------|
| `{get-data}` | {Fetches/computes data} | `widget({ component: "{widget-name}", props: {...} })` |

### Widget: `{widget-name}`
- **Props**: `{ field1: type, field2: type }`
- **Renders**: {Concrete description — "a table of books with title, author, and rating columns", not "displays data"}

### Key Patterns
- Use mock data in index.ts — connect real APIs later
- Check `isPending` before accessing widget props
- Apply `useWidgetTheme()` for light/dark from day one
- Wrap in `McpUseProvider` with `autoSize`

### Done When
- [ ] Tool returns widget with correct props
- [ ] Widget renders correctly in Inspector
- [ ] Light and dark themes both work

---

## Step 2: {Interactive Feature} (callTool)

**Goal**: Add user interaction via `useCallTool()`. This is the core MCP Apps differentiator.

### New Tools

| Tool | Description | Called By |
|------|-------------|-----------|
| `{action-tool}` | {What the action does} | Widget (useCallTool) |

### Widget Changes
- **Adds**: {Specific UI — "a form with title/author inputs and an Add Book button", not "a form"}
- **Uses**: `useCallTool("{action-tool}")` to send actions to server
- **Feedback**: {How success/error is communicated — toast, inline message, optimistic update}

### Key Patterns
- `useCallTool()` for all widget-to-server communication
- Disable interactive elements while `isPending`
- Optimistic updates where appropriate (update UI before server confirms)
- The display tool from Step 1 is re-called after mutations to refresh the widget

### Done When
- [ ] Action tool works when called from Inspector
- [ ] Widget calls tool via button/form and UI updates
- [ ] Error states show user-friendly feedback
- [ ] Step 1 widget still works correctly

---

## Step 3: {Expansion Feature}

**Goal**: {Extend with new widget, external API, or multi-tool flow}

### Builds On
- Uses {what from Step 1/2} as foundation
- Adds {new capability that extends the app}

### New Components
{Tools, widgets, or integrations added in this step}

### Done When
- [ ] {Step-3-specific criteria}
- [ ] All Step 1 and Step 2 features still work
- [ ] Full flow testable end-to-end in Inspector

---

## Design Direction
- **Product Type**: {e.g., dashboard, tracker, tool, catalog}
- **Visual Style**: {e.g., clean minimal, warm and friendly, data-dense professional}
- **Accent Color**: {hex + name, e.g., #3B82F6 blue}
- **Key UI Elements**: {cards, tables, charts, forms — be specific}
- **Dark Mode**: Required — use `useWidgetTheme()` for all color values
- **Closest Reference App**: {Which ext-apps example is closest — budget-allocator, scenario-modeler, customer-segmentation, or cohort-heatmap}
```

## Notes for Implementation

These notes go in the PRD but are directed at Claude during implementation:
- Invoke `/mcp-apps-builder` for ALL implementation (tools, widgets, response helpers, state)
- Invoke `/ui-ux-pro-max` for all widget styling decisions
- Read `references/mcp-widget-constraints.md` from `mcp-app-kickstart` for iframe/sizing rules
- Start with mock data — connect APIs in Step 3 or later
- One tool = one capability. Don't combine multiple actions in one tool
- Return complete data upfront. Avoid lazy-loading patterns
- Test each step in Inspector before moving to the next
