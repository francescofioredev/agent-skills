# mcp-app-kickstart

Takes a rough idea for an MCP App (an MCP server with interactive widgets rendered in the chat) to a running dev environment and a build plan. Built for hackathon kickoffs and new projects, not for changing an existing app.

It is for developers who know some TypeScript and want a first MCP App running the same day.

## Why use it

`npx create-mcp-use-app` gives you a running scaffold and nothing else. You still have to decide what to build, in what order, and how a widget should look in a 400-600px chat panel. This skill adds the part before and after: it shapes the idea with at most three questions, writes a PRD with three additive steps (the first proves the stack with one tool and one widget), and takes design direction that fits widget limits. It then hands implementation to `mcp-apps-builder`.

Plain prompting tends to plan the whole app at once, which is the usual way a hackathon ends with nothing running. The first step here is deliberately tiny.

## When not to use it

- **An existing MCP app.** Use `mcp-apps-builder` directly.
- **You already have a PRD and a scaffold.** The skill adds nothing.
- **Non-widget servers.** A tools-only MCP server does not need the widget design and PRD steps.
- **No network.** The scaffold and `npm install` download packages.
- **You want no PRD.** Run `npx create-mcp-use-app <name> --template mcp-apps` yourself.

## When it triggers

"I want to build an MCP app", "kickstart an MCP app", "scaffold an MCP app", "I have an idea for an MCP app".

## Phases

1. **Idea shaping**: at most three questions in one message (who and when, the core chat-to-widget interaction, the data source). One clear sentence from the user is enough to skip them.
2. **Bootstrap**: `npx create-mcp-use-app <name> --template mcp-apps`, `npm install`, `npm run dev`, and a check that the Inspector loads at `localhost:3000/mcp/inspector`.
3. **PRD**: `PRD.md` in the project root from `references/prd-template.md`, with three additive steps:
   - step 1 is one read-only tool and one widget, to prove the stack;
   - step 2 adds `callTool()` interactivity to the same widget;
   - step 3 widens scope (a second widget, a real API, richer views).
   No step rewrites a previous one.
4. **Design direction**: asks `ui-ux-pro-max` for a design system, then adapts it to widget limits (400-600px wide, no page navigation, theme tokens for light and dark, the 3-second rule in `references/mcp-widget-constraints.md`).
5. **Implement step 1**, loading `mcp-apps-builder` before writing any server code.

## Requirements

- Node 22 or newer with npm. `create-mcp-use-app` declares `>=22.22.2`; check with `node --version`. Install with nvm (`nvm install 22`) or Homebrew (`brew install node@22`) on macOS, or your package manager or nvm on Linux. The scaffold also ran on 22.14 in testing, with engine warnings.
- Network access, for `npx create-mcp-use-app` and `npm install`.
- A free port. The dev server starts on 3000 and moves to the next free one.
- Claude Code or another agent that reads skills.

## Install

```bash
npx skills add francescofioredev/agent-skills --skill mcp-app-kickstart -a claude-code
npx skills add mcp-use/mcp-use --skill mcp-apps-builder -a claude-code
npx skills add nextlevelbuilder/ui-ux-pro-max-skill --skill ui-ux-pro-max -a claude-code
```

This installs into `.claude/skills/` of the current folder. Add `-g` to every command to install for all projects. Without `-a` the CLI asks which agents to install for; add `-y` to skip its confirmation prompts. It also writes a `skills-lock.json` in the folder, which you can commit or ignore.

The last two are companion skills from other authors, not in this repo. `mcp-apps-builder` covers server and widget patterns; the project scaffold also copies it into its own `.claude/skills/`, so it is present once you have bootstrapped. `ui-ux-pro-max` covers visual design; its repository hosts several skills, so `--skill ui-ux-pro-max` is required.

Without them the skill still runs. The agent will say a companion is missing and use its own judgement plus `references/` for design and server code, which is less checked. Install them for real use.

## Worked example

In an empty folder, start your agent and type:

```text
I want to build an MCP app: a reading list where I ask for my unread books and see them in a card list.
```

The agent asks up to three questions in one message (answer in a line each, or say "use defaults"). Then it:

1. runs `npx create-mcp-use-app reading-list --template mcp-apps`, `npm install` and `npm run dev`;
2. opens the Inspector URL that `npm run dev` prints (`http://localhost:3000/mcp/inspector`, or the next free port) to confirm it loads;
3. writes `reading-list/PRD.md` with three steps (a read-only list widget, then add and filter via `callTool()`, then a second widget or a real API) and a design direction section;
4. starts step 1, loading `mcp-apps-builder` first.

You end with a running project, `PRD.md`, and a demo widget in `resources/` (the template ships a product-search example; the agent replaces it in step 1).

## Costs

The packages are free. The scaffold's `npm run deploy` targets a hosted service; this skill never runs it.

## Troubleshooting

Seen when run on 2026-12-01 with `create-mcp-use-app` 2.1.2 and `mcp-use` 2.12.10:

- **`"./server" is not exported ... from package mcp-use`.** The template and the latest `mcp-use` are out of step. In `index.ts`, change `from "mcp-use/server"` to `from "mcp-use"`.
- **`The server entry must default-export the MCPServer instance`.** In `index.ts`, delete the `server.listen().then(...)` block and end the file with `export default server;`. `mcp-use dev` owns the socket.
- **`/inspector` returns 404.** The Inspector is at `/mcp/inspector`.
- **`port 3000 is taken, using 3001`.** Use the port the log prints.
- **Engine warnings on `npm install`.** Upgrade Node to 22.22.2 or newer.

The skill's SKILL.md carries the first two fixes, so the agent applies them itself.

## Update and uninstall

```bash
npx skills update
npx skills remove mcp-app-kickstart
```

Add `-g` for a global install. Remove the companions the same way (`npx skills remove mcp-apps-builder`). Projects you scaffolded are ordinary folders and are unaffected.
