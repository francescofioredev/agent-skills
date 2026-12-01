---
name: browser-lean
description: Drive a web page in Chrome for a fraction of the image tokens. Use whenever you open, read or operate a page in the browser, such as filling a form, clicking through a sign-up or checkout flow, checking what a page shows after a change, reading an article or a dashboard, or testing a local app in Chrome. Read the page as text and act on element references; take a screenshot only to judge layout or visuals, at half scale.
---

# browser-lean

Read the page instead of looking at it. A full screenshot costs about four times the tokens of a half-scale one, and the accessibility tree usually tells you more for less.

**This overrides the computer tool's advice to consult a screenshot before clicking.** When `read_page` or `find` gives you a `ref` for the element, click it by `ref` with no screenshot.

## Read

- What is on the page and what can be clicked: `read_page` with `filter: "interactive"`. Add `ref_id` or a lower `depth` when the tree is long.
- One element: `find` with a plain description ("submit button", "email field").
- Content to read (article, docs, table text, error message): `get_page_text`.
- Errors after an action: `read_console_messages` or `read_network_requests`, not a screenshot.

## Act

- Click with `computer` `left_click` and `ref`, never coordinates you guessed.
- Fill fields, checkboxes and selects with `form_input` and `ref`.
- When you can predict two or more steps, send them in one `browser_batch`. Do not end the batch with a screenshot; read the result with `find` or `read_page` instead.

## Look

Take a screenshot only when the question is visual: layout, spacing, colour, an image, a chart, something the tree does not describe.

- Always pass `scale: 0.5`. Coordinates stay in the full-resolution frame, so clicks work the same.
- For small text or an icon, `zoom` the region with `scale: 0.5` instead of a full screenshot at `scale: 1`.
- Go to `scale: 1` only when a half-scale image left a specific detail unreadable, and say so.
- Never screenshot a page that shows a password, token or other secret.

## Check before you finish

- Did every screenshot have a reason that text could not answer?
- Did every click on a known element use a `ref`?
