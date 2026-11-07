# mcp-app-kickstart

Takes a rough idea for an MCP App (an MCP server with interactive widgets rendered in the chat) to a running dev environment and a build plan. Built for hackathon kickoffs and new projects, not for changing an existing app.

```bash
npx skills add francescofioredev/agent-skills --skill mcp-app-kickstart
npx skills add mcp-use/mcp-use --skill mcp-apps-builder
npx skills add nextlevelbuilder/ui-ux-pro-max-skill
```

The last two are companion skills it calls: `mcp-apps-builder` for server and widget patterns, `ui-ux-pro-max` for visual design. This skill owns only the idea → PRD → bootstrap part and does not duplicate them.

## When it triggers

"I want to build an MCP app", "kickstart an MCP app", "scaffold an MCP app", "I have an idea for an MCP app".

## Phases

1. **Idea shaping**: at most three questions in one message (who and when, the core chat-to-widget interaction, the data source). One clear sentence from the user is enough to skip them.
2. **Bootstrap**: `npx create-mcp-use-app <name> --template mcp-apps`, `npm install`, `npm run dev`, and a check that the Inspector loads at `localhost:3000/inspector`.
3. **PRD**: `PRD.md` in the project root from `references/prd-template.md`, with three additive steps:
   - step 1 is one read-only tool and one widget, to prove the stack;
   - step 2 adds `callTool()` interactivity to the same widget;
   - step 3 widens scope (a second widget, a real API, richer views).
   No step rewrites a previous one.
4. **Design direction**: asks `ui-ux-pro-max` for a design system, then adapts it to widget limits (400-600px wide, no page navigation, theme tokens for light and dark, the 3-second rule in `references/mcp-widget-constraints.md`).
5. **Implement step 1**, loading `mcp-apps-builder` before writing any server code.

## Requirements

Node and npm.
