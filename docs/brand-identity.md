# brand-identity

Creates, refreshes or extends a brand identity the way identity designers work. The usual AI failure is jumping straight to a palette and a font, which lands on the category average. This skill runs strategy first, concept second, system third and proof last, and backs the visual choices with scripts instead of eyeballing.

```bash
npx skills add francescofioredev/agent-skills --skill brand-identity -g
```

## Why use it

Plain prompting, or a UI skill such as `frontend-design` or `ui-ux-pro-max`, goes from "make me a brand" to a palette and a font in one step. The result sits near the category average. This skill makes you write a brief with sacred facts, audit real competitors and choose between three territories first. The visual system then has to trace back to one of those.

It also measures instead of judging by eye. Contrast comes from `palette.mjs check`, small-size legibility from `logo-sheet.sh`, and the review has pass/fail gates. Use a UI skill when you only need a page styled; use this one when the identity itself has to be defended.

## When not to use it

- **You only need a palette or a page.** Seven phases is heavy for that.
- **The owner has fixed parts of the brand.** In a Refresh the skill still pushes changes. In one session it put a logo-change page on the canvas after the user had said the logo stays, and it proposed dropping a motif the owner wanted to keep. State what is frozen in the first message; Refresh treats it as a sacred fact, but check the territories against it.
- **It was installed mid-session.** The agent may not load it. Start a new session, or ask it to read `SKILL.md` first.
- **You need legal or human proof.** Trademark clearance, recognition tests, print proofs and font licences stay with you.

## In practice

- **Holiday-apartment business, Nov 2026, Refresh.** Brief, audit of 12 category and 5 adjacent brands (screenshotted), three territories.
- **Same project, review phase.** Gates G1-G3 passed, 22/28. G1 caught two failing contrast pairs (olive text at 3.97:1, apartment colours on stone at 4.06-4.35:1) and turned them into usage rules. G2 found the 16 px favicon weak.
- **Same project, tokens.** 116 DTCG tokens, 0 broken aliases. The consistency check folded about 40 font sizes and about 30 one-off hex values into the tokens.
- Before the skill, the same project had two rounds of design directions by plain prompting, without gates.

## When it triggers

Requests to create or redo a brand, logo, visual identity, brand guidelines, colour palette, brand typography or design tokens, or a design phase that needs a brand system before pages are built. It also triggers on Italian phrasing ("identità visiva", "palette colori", "logo nuovo").

Example prompts:
- "Create a brand identity for a small winery in Langhe."
- "We have a logo and one colour. Build the rest of the system around it."
- "Refresh this B&B's brand, keep what guests already recognise."

## Modes

| Mode | When | Phases |
|---|---|---|
| New | No brand exists | 1-7 |
| Refresh | A brand exists; keep its recognised equity | 1-7, with the equity as fixed facts |
| Extend | A logo or colours exist; derive the rest | 1 (short), 5, 6, 7 |

## The seven phases

| Phase | What happens | Gate |
|---|---|---|
| 1 Strategy | Reads existing material, asks at most 8 questions, writes `brief.md`: onliness statement, attributes with limits, sacred facts (real place, material, name, heritage) | User confirms the brief |
| 2 Audit | 8-12 competitors and 3-5 adjacent brands, captured for real, classified into dominant / residual / emergent codes; Keep / Break / Borrow | — |
| 3 Bridge | Attribute → decision map; 3-5 candidate ownable assets, each with a swap test | — |
| 4 Territories | Three concept-led directions, each with a hero application at real size; one recommended | User picks; recorded in `decisions.md` |
| 5 System | Logo family, colour, type, spacing, shape, elevation, devices, icons, imagery, motion | Logo sheet and contrast matrix pass |
| 6 Applications | Touchpoints chosen by vertical and production limits (thermal print, stamp, embroidery, signage distance), including the two hardest; flat mockups; optional photoreal scenes | No new decisions needed |
| 7 Review | Critique against a list of AI-generic tells, rubric of 14 criteria, then guidelines, asset kit and DTCG tokens | Gates G1-G3 pass, score ≥ 20/28 |

Every major choice goes into `decisions.md` with the alternative it rejected and why.

## Scripts

All in `skills/brand-identity/scripts/`.

| Script | What it does |
|---|---|
| `palette.mjs scale <hue> <chroma>` | 12-step light and dark OKLCH scales clamped to sRGB, with a role per step. `--anchor <#hex>` pins an existing colour at step 9; `--neutral` builds a tinted neutral that keeps its tint in the light steps. Output as table, CSS or JSON. |
| `palette.mjs check <fg> <bg>` | WCAG 2 ratio with AA/AAA results, plus APCA Lc for information. Exits 1 below 4.5:1. |
| `palette.mjs info <#hex>` | OKLCH values, and a warning when a colour sits too close to a Tailwind, Bootstrap or Material default. |
| `logo-sheet.sh <out.png> <svg>…` | Proof sheet for every SVG at 128/64/32/16px, 16px enlarged, on dark, one-colour black and white, and blurred. |
| `mockups.mjs <brand.json> <out-dir>` | 20 flat application mockups built from the real tokens, fonts and SVGs (web, phone, WhatsApp, social, app icon, favicon, business card, letterhead, sign, door plate, wine bottle, jar, wrapping paper, price tag, apron, tote, menu, key card, email signature, slide). `--only` picks ids, `--png` screenshots with headless Chrome. Format of the brand file: `assets/brand.example.json`. |
| `scene.sh <out.png> "<scene>" [ref.png]` | One photoreal mood scene from ChatGPT's image model through the Codex CLI, using a ChatGPT login (no API key). Pass a flat mockup crop as reference so the real artwork is placed rather than reinvented. Illustrative only; it uses your ChatGPT quota, so the skill asks before running it. |

## Vertical playbook

`references/verticals.md` holds a method for any business (journey → touchpoints → production limits → the two hardest tests) and ten sector sheets: winery, butcher/deli, tech startup, hotel, B&B, masseria/agriturismo, law firm, restaurant, retail, wellness. Each lists the touchpoints that matter, the hardest tests, legal space to reserve (EU wine e-label, food information, INCI), category codes to keep or break, and the mockups to run.

## Requirements

- Node 18+ for `palette.mjs` and `mockups.mjs`.
- ImageMagick 7 (`magick`) for `logo-sheet.sh`.
- Chrome or Chromium for `mockups.mjs --png` (set `CHROME` if it is not in a standard path).
- Optional: [Codex CLI](https://github.com/openai/codex) logged in with a ChatGPT account for `scene.sh`.

## What it cannot verify

Trademark clearance, recognition tests with real people, printed proofs and font licence fine print. The skill lists these as human next steps instead of claiming them.

## Sources

`references/sources.md` lists the books, standards and docs behind the rules (Wheeler, Neumeier, Romaniuk, WCAG 2.2, APCA, Radix, Carbon, Utopia, DTCG and others).
