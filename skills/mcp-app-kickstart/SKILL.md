---
name: mcp-app-kickstart
description: |
  Kickstart a new MCP App project from a rough idea to a running dev environment. Handles idea shaping (max 3 questions), PRD generation with an incremental 3-step build plan, UI/UX design direction, and project bootstrapping via npx create-mcp-use-app. Delegates implementation to mcp-apps-builder and visual design to ui-ux-pro-max.
  Triggers: "I want to build an MCP app", "kickstart an MCP app", "create a new MCP app project", "scaffold an MCP app", "I have an idea for an MCP app", starting a new MCP App from scratch, hackathon kickoff. NOT for modifying existing MCP apps — use mcp-apps-builder directly.
---

# MCP App Kickstart

Turn a rough idea into a running MCP App project with a structured build plan.

**Companion skills**: `/mcp-apps-builder` (implementation patterns) and `/ui-ux-pro-max` (visual design). Invoke them explicitly at the workflow points specified below — do not reimplement what those skills cover.

Install if missing (the scaffold in Phase 2 also drops `mcp-apps-builder` into the project's `.claude/skills/`):
```bash
npx skills add mcp-use/mcp-use --skill mcp-apps-builder -a claude-code
npx skills add nextlevelbuilder/ui-ux-pro-max-skill --skill ui-ux-pro-max -a claude-code
```
If a companion is not available, say so, continue with your own judgement and the files in `references/`, and tell the user which part is unchecked.

## Workflow

1. **Idea Shaping** — Clarify the idea with max 3 questions
2. **Bootstrap** — Scaffold project with `npx create-mcp-use-app`
3. **Generate PRD** — Create PRD.md inside the project with 3 incremental build steps
4. **Design Direction** — Generate UI/UX recommendations for widgets
5. **Implement Step 1** — Start building

---

## Phase 1: Idea Shaping

Get just enough context to write a good PRD. Ask **at most 3 questions**, covering:

1. **Who and when?** — Who uses this app? What triggers them to open it?
2. **Core interaction?** — What does the user say in chat, and what widget appears?
3. **Data source?** — In-memory mock data, external API, or user-provided input?

**Rules:**
- One sentence from the user is enough to proceed. Don't over-interview.
- If the idea is clear, skip straight to Phase 2 with zero questions.
- If you ask questions, ask them all in one message, not one at a time.
- Infer reasonable defaults for anything the user doesn't specify.

---

## Phase 2: Bootstrap

Scaffold the project before generating any files.

### 1. Scaffold
```bash
npx create-mcp-use-app {kebab-name} --template mcp-apps
```

### 2. Setup
```bash
cd {kebab-name}
npm install
```

### 3. Start dev server
```bash
npm run dev
```

### 4. Verify
`npm run dev` prints the MCP endpoint and Inspector URL (`http://localhost:3000/mcp/inspector`; the port moves up if 3000 is taken). Open it; if it loads, the project is ready.

If dev fails with `"./server" is not exported`, or says the entry must default-export the server: in `index.ts` import from `"mcp-use"` instead of `"mcp-use/server"`, and replace the `server.listen()` call with `export default server;`. (Template and latest `mcp-use` were out of step on 2026-12-01.)

---

## Phase 3: Generate PRD.md

Read the PRD template from [references/prd-template.md](references/prd-template.md) and create a `PRD.md` file **inside the project root** (`{kebab-name}/PRD.md`), adapted to the specific app.

### Step Decomposition Heuristics

Use these patterns to choose what goes in each step:

**Step 1 — Display-only widget** (always read-only, validates the stack):
- Table or list of items (books, tasks, entries)
- Summary dashboard with computed values (totals, averages, counts)
- Chart or visualization (bar chart, donut, timeline)
- Formatted preview (invoice, card, document, profile)

**Step 2 — Add callTool() interactivity** (always extends Step 1's widget):
- Add/remove/edit items via a form in the widget
- Filter, sort, or search controls
- Toggle views or modes (list/grid, date ranges)
- Submit button that triggers server-side computation

**Step 3 — Expand scope** (always builds on Steps 1-2):
- Second widget (detail view, export panel, report)
- External API integration (fetch real data, third-party service)
- Complex multi-tool coordination (tool chains, dependent actions)
- Richer visualization (charts, maps, comparison views)

### Anti-Patterns

- **Step 1 with interactivity** — Too complex for a foundation step. Step 1 proves the stack works.
- **Step 2 requiring a new widget file** — Step 2 extends Step 1's widget, not creates a new one.
- **Step 3 disconnected from Steps 1-2** — Step 3 must build on the existing foundation.
- **Any step that rewrites previous step code** — Each step is additive. If Step 2 requires rewriting Step 1, the decomposition is wrong.
- **More than one tool in Step 1** — Keep it simple. One tool, one widget, one proof of concept.

---

## Phase 4: UI/UX Design Direction

Before writing the PRD's Design Direction section:

1. **Read** [references/mcp-widget-constraints.md](references/mcp-widget-constraints.md) for MCP-App-specific constraints (iframe sizing, navigation rules, 3-second rule, reference examples)

2. **Invoke `/ui-ux-pro-max`** to generate a design system for the app. Describe the product type, visual style, and key UI elements so the skill can produce a tailored design direction.

3. **Adapt** the design system output to widget constraints:
   - Constrain to 400-600px width — simplify any wide layouts
   - Replace page navigation with tabs/accordions
   - Ensure all colors use theme tokens for light/dark
   - Verify choices against the 3-second rule

4. **Write** the Design Direction section in the PRD with the adapted recommendations.

---

## Phase 5: Implement Step 1

Begin implementing Step 1 from the PRD:
- **Invoke `/mcp-apps-builder`** before writing any MCP server code (tools, widgets, response helpers, state management). This is mandatory — do not implement MCP patterns without loading it first.
- **Invoke `/ui-ux-pro-max`** when styling widgets (colors, typography, layout, component styling).
- **Read** [references/mcp-widget-constraints.md](references/mcp-widget-constraints.md) for iframe sizing and navigation rules.

---

## How the Three Skills Compose

| Concern | Skill | Invocation |
|---------|-------|------------|
| Idea → Bootstrap → PRD | **mcp-app-kickstart** (this skill) | Auto-triggers on kickstart requests |
| Tool/widget/server patterns | **`/mcp-apps-builder`** | Invoke before writing any MCP server code (Phase 5) |
| Visual design, colors, typography | **`/ui-ux-pro-max`** | Invoke at Phase 4 and when styling widgets |
| Widget viewport/iframe constraints | **mcp-app-kickstart** references | Read [mcp-widget-constraints.md](references/mcp-widget-constraints.md) at Phase 4 and during implementation |

Do not duplicate knowledge across skills. Invoke `/mcp-apps-builder` for implementation patterns. Invoke `/ui-ux-pro-max` for design guidance. This skill owns the PRD structure, step decomposition, and bootstrap workflow.
