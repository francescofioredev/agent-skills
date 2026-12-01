# browser-lean

A skill that makes Claude drive Chrome by reading the page instead of looking at it. It reads the accessibility tree or the page text, clicks and fills fields by element reference, and takes a screenshot only when the question is visual, at half scale.

It is for people who use Claude Code with the Claude in Chrome extension and see browser tasks burn through context on screenshots.

## Why use it

The Chrome `computer` tool tells Claude to consult a screenshot before clicking. Followed literally, every click costs a full-size image. The same extension also offers `read_page`, `find` and `form_input`, which return element references (`ref`) that a click can use directly, and a `scale` parameter on screenshots. Its own schema says `scale: 0.5` halves width and height for about a quarter of the image tokens.

The skill puts those together: text first, `ref` clicks, batched steps, and half-scale screenshots for the cases that need eyes. It says plainly that a `ref` click overrides the screenshot-first advice.

## When not to use it

- **The task is visual.** Checking a design against a mockup, judging spacing or colour, reading a chart. The skill still allows screenshots there, but most of the work is looking, so it saves little.
- **Canvas, WebGL or image-only pages.** The accessibility tree is empty or useless; there is nothing to read.
- **Your extension has no `scale` parameter.** Older versions of Claude in Chrome reject it. The text-first rules still help.
- **You use a different browser tool** (Playwright MCP, Puppeteer). The tool names in the skill are those of Claude in Chrome.

## Requirements

- Claude Code with the Claude in Chrome extension connected.
- Nothing else: no keys, no other plugin.

## Install

Project scope, for Claude Code:

```bash
npx skills add francescofioredev/agent-skills --skill browser-lean -a claude-code
```

Global, so it works in every project:

```bash
npx skills add francescofioredev/agent-skills --skill browser-lean -g -a claude-code
```

## Use it

It loads on its own when a task drives a page in Chrome: "fill in the sign-up form on localhost:3000", "click through checkout and tell me what the confirmation says", "check what the dashboard shows now". You can also name it: "use browser-lean".

What changes in a session:

1. Claude reads the page with `read_page` (`filter: "interactive"`), `find` or `get_page_text`.
2. It clicks with `ref` and fills with `form_input`, batching steps it can predict in `browser_batch`.
3. It screenshots only for layout or visuals, with `scale: 0.5`, and zooms a region for small text.

## With system-one

The [system-one](system-one.md) plugin has a `browse` hook that adds the scale to any Chrome screenshot or zoom that sets none. It catches the screenshots Claude takes without the skill. The two work alone or together.
