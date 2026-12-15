# agent-skills

The skills I write and use day to day with Claude Code. Each one is a folder with a `SKILL.md` and whatever scripts, references and templates it needs. They follow the open [Agent Skills](https://agentskills.io) format, so the [`skills` CLI](https://github.com/vercel-labs/skills) can install them for Claude Code and the other agents it supports.

## Install

```bash
# pick from the list
npx skills add francescofioredev/agent-skills

# one skill, for Claude Code only, in the current project, no prompts
npx skills add francescofioredev/agent-skills --skill brand-identity -a claude-code -y

# one skill, globally for your user
npx skills add francescofioredev/agent-skills --skill brand-identity -a claude-code -g -y

# see what is in the repo without installing
npx skills add francescofioredev/agent-skills --list
```

### Install as a plugin

For Claude desktop and Cowork (no Claude Code needed), brand-identity is also a plugin, `brand-studio`:

```
/plugin marketplace add francescofioredev/agent-skills
/plugin install brand-studio@francesco-skills
```

In the app, add the marketplace from the Plugins menu; steps and the upload fallback (`scripts/build-plugin.sh`) are in [docs/brand-identity.md](docs/brand-identity.md#use-it-from-the-claude-app-and-cowork).

For Claude Code, system-one is a plugin only:

```
/plugin marketplace add francescofioredev/agent-skills
/plugin install system-one@francesco-skills
```

Credentials, settings and hook switches are in [plugins/system-one/README.md](plugins/system-one/README.md).

Without `-g` the skill goes into the current project. Without `-a claude-code` the CLI asks which agents to install for. Remove one with `npx skills remove <name>`, and update with `npx skills update`.

## Skills

| Skill | What it does | Needs |
|---|---|---|
| [brand-identity](docs/brand-identity.md) | Builds a brand identity the way a studio does, or runs one task alone: type specimens and weight building, OKLCH palette and contrast, logo balance, flat and photoreal mockups, asset kit, DTCG tokens. Light strategy, competitor audit and three territories come first in a full run. | Node 18+; Python 3 + `fonttools` for type building; ImageMagick 7; Chrome; Codex CLI for scenes (optional) |
| [md-to-dashboard](docs/md-to-dashboard.md) | Turns a Markdown or Excel file into a section of a static dark-theme dashboard: KPI strip, Chart.js charts, sources, Cmd+K search. No build step. | Python 3.8+ (+ `openpyxl` for .xlsx); a browser |
| [mcp-app-kickstart](docs/mcp-app-kickstart.md) | Takes a rough idea for an MCP App to a running project: at most 3 questions, scaffold with `create-mcp-use-app`, a PRD with three additive build steps, widget design direction. | Node 22+, npm, network; companion skills `mcp-apps-builder` and `ui-ux-pro-max` (install commands in the doc) |
| [disk-cleanup](docs/disk-cleanup.md) | Weekly disk check for a developer Mac: caches, closed Claude Code scratchpads, growth since last week. Proposes, then deletes only what you pick. Has an unattended mode for scheduled runs. | macOS, bash; optional tools per hotspot |
| [browser-lean](docs/browser-lean.md) | Makes Claude drive Chrome by reading the page: accessibility tree and page text first, clicks and form fills by element reference, batched steps, screenshots only for visuals and at half scale. | Claude Code with Claude in Chrome |
| [orchestrate](docs/orchestrate.md) | Runs multi-part work as an orchestrator over parallel subagent lanes: role agents, a git-backed state repo for claims and numbers, tiered questions, and a `lean` or `full` profile so review cost matches the stakes. | Claude Code, Python 3, git; a state repo made with `fleet init`; `gh` for PRs; Linear optional |
| [codex-writer](docs/codex-writer.md) | Hands texts meant for people (emails, messages, site copy, posts) to the Codex CLI. Claude gathers the facts and writes a thin brief, Codex writes, Claude checks the facts and sends corrections back to Codex without touching its wording. | Codex CLI, logged in; bash |

## Plugins

| Plugin | What it does | Install |
|---|---|---|
| [system-one](plugins/system-one/README.md) | Small typed models (Jev, Clairic, Clef) inside Claude Code: seven MCP tools, a prompt router and guard hooks. Hooks are off until you switch them on; a daily cap stops hook spend. Needs Node 22 and your own TypeSafe and Cloudflare keys. Unofficial. Reference: [docs/system-one.md](docs/system-one.md). | `/plugin install system-one@francesco-skills` |

### Published separately

| Skill | What it does | Install |
|---|---|---|
| [agentic-infra](https://github.com/francescofioredev/agentic-infra-claude-skill) | Knowledge base and linter for agentic AI architecture: 21 design patterns, ADR review, structured findings. | `npx skills add francescofioredev/agentic-infra-claude-skill` |
| [coding-agent-sync](https://github.com/francescofioredev/coding-agent-sync) | One `agents.yaml` manifest generates the instruction files for every coding agent (`AGENTS.md`, `CLAUDE.md`, Cursor, Windsurf…) and detects drift. | `npx skills add francescofioredev/coding-agent-sync` |

## Which skill when

| Situation | Skill |
|---|---|
| Disk is full or low on a dev Mac | disk-cleanup |
| New brand, or a refresh that must keep what people recognise | brand-identity |
| Work with two or more independent parts you want run in parallel | orchestrate |
| Data in Markdown or Excel that should become a shareable page | md-to-dashboard |
| A rough idea for an MCP App, nothing built yet | mcp-app-kickstart |
| Driving a web page in Chrome: forms, flows, checking what a page shows | browser-lean |
| Reviewing an agentic architecture design | agentic-infra |
| One instruction source for several coding agents | coding-agent-sync |

Each doc has a "When not to use it" section; read it before committing to a skill.

## Layout

```
skills/<name>/SKILL.md      instructions the agent loads when the skill triggers
skills/<name>/references/   detail loaded on demand, phase by phase
skills/<name>/scripts/      deterministic helpers the agent runs
skills/<name>/assets/       templates and examples used in the output
docs/<name>.md              human documentation: what, when, how, requirements
plugins/<name>/             a full plugin: manifest, hooks, MCP server, tests
```

`.claude-plugin/marketplace.json` exposes the plugins. `scripts/validate.sh` checks every skill's frontmatter and each plugin's manifest and syntax, and runs in CI with the plugin tests.

## License

[Apache-2.0](LICENSE).
