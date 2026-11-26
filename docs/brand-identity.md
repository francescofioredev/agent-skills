# brand-identity

Creates, refreshes or extends a brand identity the way identity designers work. The usual AI failure is jumping straight to a palette and a font, which lands on the category average. This skill runs strategy first, concept second, system third and proof last, and backs the visual choices with scripts instead of eyeballing.

It works as a full seven-phase run, and as a toolkit: each task (type, palette, spacing, logo balance, mockups, kit, tokens) can be run alone on an existing brand.

```bash
npx skills add francescofioredev/agent-skills --skill brand-identity -g
```

Claude desktop and Cowork: see [Use it from the Claude app and Cowork](#use-it-from-the-claude-app-and-cowork).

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
- **Three projects, one retrospective** (a holiday-apartment business, a drinks start-up, an agriturismo). What the toolkit changed:
  - Every mark the AI invented was rejected. Every mark traced from the owner's or designer's own drawing passed first time; in one project that came after about 30 AI variants. The skill now traces first and only draws when nothing exists.
  - Type was the biggest time sink: about 8 rounds on one logotype, 4 family swaps on another, none on the third. Weights are now built by interpolating the official masters, and a glyph board shows what is missing before the owner sees it.
  - Two projects wrote the tokens build from scratch, and a third skipped it. It is now one script.
  - A first round shown without a mood check scored 0 of 10. A 3-pole mood check now comes before the territories.
  - Flat SVG mockups were not what owners meant by "mockup". Photoreal scenes now put the real flat artwork on top.
  - Facts read off photos ("arches", "pointed arch") survived handoffs unchecked. The brief now marks each fact as seen or verified.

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
| 1 Strategy | Reads existing material, asks at most 8 questions, writes `brief.md`: onliness statement, attributes with limits, sacred facts (real place, material, name, heritage), each tied to its photo path. A 3-pole mood check runs before the brief is committed | User confirms the brief |
| 2 Audit | 8-12 competitors and 3-5 adjacent brands, captured for real, classified into dominant / residual / emergent codes; Keep / Break / Borrow | — |
| 3 Bridge | Attribute → decision map; 3-5 candidate ownable assets, each with a swap test | — |
| 4 Territories | Three concept-led directions, each with a hero application at real size; one recommended | User picks; recorded in `decisions.md` |
| 5 System | Logo family, colour, type, spacing, shape, elevation, devices, icons, imagery, motion | Logo sheet and contrast matrix pass |
| 6 Applications | Touchpoints chosen by vertical and production limits (thermal print, stamp, embroidery, signage distance), including the two hardest; flat mockups; optional photoreal scenes | No new decisions needed |
| 7 Review | Critique against a list of AI-generic tells, rubric of 14 criteria, then guidelines, asset kit and DTCG tokens | Gates G1-G3 pass, score ≥ 20/28 |

Every major choice goes into `decisions.md` with the alternative it rejected and why.

## Task index

Run any of these on its own. All scripts live in `skills/brand-identity/scripts/`.

| I want to... | Script | Needs |
|---|---|---|
| Compare candidate fonts side by side | `node type-specimen.mjs <out-dir> --text "<brand name>" --fonts "A,B" [--files a.ttf] [--sizes 16,24,48,96,160] [--png]` | Node; Chrome for `--png` |
| Build a heavier or lighter weight from two masters | `python3 font-weight.py instance <regular> [<heavy>] [--t <0..1>] [--axis wght=650] --out <file> [--family "<Name>"]` (two masters, or one variable font) | Python 3, `pip install fonttools` |
| Check a built font against its parent glyph by glyph | `python3 font-weight.py coverage <new> <parent> <out-dir> [--png]` | Python 3, `fonttools`; Chrome for `--png` |
| Build a colour scale, or check a pair | `node palette.mjs scale <hue> <chroma>` and `palette.mjs check <fg> <bg> [--no-fail]` | Node |
| Check how a colour sits against framework defaults | `node palette.mjs info <#hex>` | Node |
| Proof the logo at 128/64/32/16 px | `logo-sheet.sh <out.png> <svg>...` | ImageMagick 7 |
| Balance a lockup (gap, ratio, alignment, icon gap) | `node lockup-balance.mjs <lockup.json> <out-dir> --lever gap\|ratio\|align\|icon-gap\|mark-size [--values a,b,c] [--png]` | Node; Chrome for `--png` |
| Render flat mockups from the real tokens | `node mockups.mjs <brand.json> <out-dir> [--only ids] [--png] [--list]` | Node; Chrome for `--png` |
| Generate a photoreal mood scene | `scene.sh <out.png> "<scene>" [--photo p.jpg]... [--look "<text>" \| --look-file f] [--ratio 3:2] [ref.png ...]` | Codex CLI logged in to ChatGPT, else it prints the prompt to paste into ChatGPT |
| Put the real flat artwork on a generated product | `composite.sh <scene.png> <artwork.png> <out.png> --quad x1,y1,x2,y2,x3,y3,x4,y4 [--cylinder 0..0.95] [--feather px] [--light 0..1]` (corners TL,TR,BR,BL) | ImageMagick 7 |
| Export the asset kit (logo forms by ink, favicons, maskable, social) | `node kit-export.mjs <kit.json> <out-dir>` (format in `assets/kit.example.json`) | Node; Chrome, else ImageMagick for PNG |
| Build the design tokens | `node tokens-build.mjs <brand.json> <out-dir> [--no-fail]` | Node |

`tokens-build.mjs` writes DTCG `brand.tokens.json` and `tokens.css`, and exits 1 when a text role pair is below 4.5:1. `brand.json` takes `logo.lockup`, `mark` and optional `stacked` and `wordmark`; narrow mockups use the stacked lockup. The format is in `assets/brand.example.json`.

Each script checks its dependencies first. If one is missing it exits 2 with one line saying what to install, or the manual fallback. `kit-export.mjs` rasterizes with Chrome, else ImageMagick (`RASTERIZER=magick` or `none` forces the fallback). Every other `--png` needs Chrome; without it the script writes HTML or SVG and tells you to open it and take a screenshot. `scene.sh` uses your ChatGPT quota, so the skill asks before running it.

## Vertical playbook

`references/verticals.md` holds a method for any business (journey → touchpoints → production limits → the two hardest tests) and ten sector sheets: winery, butcher/deli, tech startup, hotel, B&B, masseria/agriturismo, law firm, restaurant, retail, wellness. Each lists the touchpoints that matter, the hardest tests, legal space to reserve (EU wine e-label, food information, INCI), category codes to keep or break, and the mockups to run.

## Requirements

- Node 18+ for every `.mjs` script.
- Python 3 and `pip install fonttools` for `font-weight.py`.
- ImageMagick 7 (`magick`) for `logo-sheet.sh`, `composite.sh` and as the PNG fallback of `kit-export.mjs` only.
- Chrome or Chromium for `--png` in `type-specimen`, `lockup-balance`, `mockups` and `font-weight coverage`, and for `kit-export` PNGs (set `CHROME` if it is not in a standard path).
- Optional: [Codex CLI](https://github.com/openai/codex) logged in with a ChatGPT account for `scene.sh`; without it the script prints the prompt to paste into ChatGPT.

## Use it from the Claude app and Cowork

For people without Claude Code. The skill ships as a plugin called `brand-studio` from `.claude-plugin/marketplace.json`.

1. **Install the plugin.** In the app: Customize, Plugins, Add, Add marketplace, paste `francescofioredev/agent-skills`. The repo is private, so connect your GitHub account when asked and give the Claude GitHub App access to it. Then install `brand-studio`.
2. **If the marketplace cannot be added**, or the skill does not load (there is a [reported bug](https://github.com/anthropics/claude-code/issues/39400) where marketplace plugins show up in Cowork without their skill files while the same plugin uploaded as a zip works), build a package and upload it: `bash scripts/build-plugin.sh <out-dir>`, then Customize, Plugins, Add, Upload plugin, pick `brand-studio.plugin`. To update, upload a new file with the same plugin name. `--short-description` swaps in a shorter skill description in the package only, for upload paths that reject the long one. `brand-identity.zip` in the same folder is for the plain skill upload (Settings, Skills).
3. **Enable code execution and file creation**, and allow network access in the settings, or the scripts and font downloads cannot run.
4. **Connect the project folder**, so outputs land next to the brand files.
5. **Smoke test.** Paste this and read the answer before starting real work:

> Check the runtimes for the brand-identity skill. Run `node --version`, `python3 --version`, `python3 -c "import fontTools"`, `magick -version`, and look for Chrome or Chromium. Report which exist, and for each missing one say what the skill will skip.

What degrades:

| Missing | Effect |
|---|---|
| Chrome | `--png` of `type-specimen`, `lockup-balance`, `mockups` and `font-weight coverage` is skipped: you get HTML or SVG to open and screenshot. `kit-export` falls back to ImageMagick |
| ImageMagick 7 | No logo proof sheet or compositing; `kit-export` still renders with Chrome |
| fontTools | `pip install fonttools`. Without it, no weight building or glyph board; compare the candidate fonts with `type-specimen.mjs` only |
| Codex CLI | `scene.sh` prints the prompt instead of generating; paste it into ChatGPT with the photos. Flat mockups still work |
| Node | Nothing runs; the method in `SKILL.md` still guides the work, with palette and contrast checked by hand |

Cowork's code environment is isolated and its runtimes are not confirmed here, which is why the smoke test comes first.

## What it cannot verify

Trademark clearance, recognition tests with real people, printed proofs and font licence fine print. The skill lists these as human next steps instead of claiming them.

## Sources

`references/sources.md` lists the books, standards and docs behind the rules (Wheeler, Neumeier, Romaniuk, WCAG 2.2, APCA, Radix, Carbon, Utopia, DTCG and others).
