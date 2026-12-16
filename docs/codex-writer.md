# codex-writer

Makes Claude Code hand texts meant for people (emails, messages, site copy, posts) to the Codex CLI. Claude gathers the facts and writes a short brief, Codex writes, Claude checks the facts and sends corrections back to Codex.

## Why use it

Some people prefer how GPT models write to how Claude writes. This skill keeps Claude for what it does well here (finding and checking facts, following procedure) and leaves the prose to Codex.

The main rule is a thin brief: who writes, who reads, the purpose, the facts, and only hard constraints. In a side-by-side test of six briefs, detailed briefs (paragraph order, prescribed sentences, tone, word counts) made every model write the same AI-sounding email; thin briefs gave varied, more natural texts. Claude also never edits Codex's wording: fixes go back to Codex in the same session. The check also asks two audit questions of the draft ("What makes this obviously AI?", "Does it state a fact that is not in the brief?"), from [antislop-copywriting](https://github.com/miqdadbadjuber/anti-slop) (MIT).

## When not to use it

- **Text that must be exact rather than well written**: commits, PRs, code comments, technical docs, legal wording. Keep those with Claude.
- **No ChatGPT/Codex access.** The skill stops if the CLI fails; it does not fall back to Claude.
- **Facts you have not checked.** Codex only sees the brief; whatever is wrong there comes out well written and wrong.

## Requirements

- [Codex CLI](https://github.com/openai/codex), logged in (`codex login`).
- bash.

## Install

```bash
npx skills add francescofioredev/agent-skills --skill codex-writer -a claude-code -g -y
```

## Configure

`scripts/codex-write.sh` defaults to `gpt-6.1-sol` at `medium` reasoning effort. Override per run:

```bash
CODEX_WRITER_MODEL=gpt-6-astra CODEX_WRITER_EFFORT=high scripts/codex-write.sh brief.md out.md
```

To pick your own default, run a few real briefs through two or three models and compare the texts side by side.

## How it runs

- Codex runs in an empty temporary folder, so no repo `AGENTS.md` shapes the writing, with a read-only sandbox.
- The script prints `session: <id>`; corrections resume that session with `--resume <id>`, so Codex keeps its own draft and voice.
- Brief template: `references/brief-template.md`.
