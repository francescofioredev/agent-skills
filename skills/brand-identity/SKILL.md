---
name: brand-identity
description: >-
  Brand identity toolkit and full method. Single tasks: mood check, palette, contrast, font shortlist or custom weight, logo balance and lockups, small-size proof, spacing, flat or photoreal mockups, favicons and asset kit, design tokens. Full run: strategy, audit, territories, system, guidelines. Use for brand, logo, rebrand, palette, font, mockup, tokens, "identità visiva", "logo nuovo".
---

# Brand identity

A toolkit first, a full run second. Most requests are one task (pick a font, balance a lockup, make the favicons): find it in the task index and do only that. A whole new identity runs the seven phases further down.

## Start: what is fixed?

Before any work, find out what is frozen. Read `brand/brief.md` if it exists; otherwise ask the user, batched in one question round:
- Is the logo fixed? The fonts? The colours?
- Are there the client's own sketches, drawings, photos or references?

Frozen and supplied material is traced faithfully: redraw it as clean vectors, set it in the supplied font, match the supplied colour. Never "correct", modernise or replace it, and never swap it for something you prefer. Your work fills the gaps around it. If a supplied piece fails a test (too thin at 16 px, contrast below 4.5:1), show the failure and propose the smallest fix; the client decides.

## Environment check

Run this once and say which tools are missing:

```sh
bash -c 'for t in node python3 magick; do command -v $t >/dev/null && echo "ok $t" || echo "MISSING $t"; done; python3 -c "import fontTools" 2>/dev/null && echo "ok fonttools" || echo "MISSING fonttools"; { [ -x "${CHROME:-}" ] || command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser || ls "/Applications/Google Chrome.app" || ls "/Applications/Chromium.app"; } >/dev/null 2>&1 && echo "ok chrome" || echo "MISSING chrome"; command -v codex >/dev/null && echo "ok codex (optional)" || echo "no codex (optional)"'
```

The scripts look for Chrome at `$CHROME` first, then the usual macOS and Linux paths, then `google-chrome`, `google-chrome-stable`, `chromium` and `chromium-browser` on `PATH`. Set `CHROME=/path/to/chrome` when it lives elsewhere.

What each gap degrades:
- **No node:** no script runs. Write boards and tokens by hand as HTML and JSON, and check contrast with the formulas in color.md.
- **No python3 or fontTools:** no `font-weight.py`. Pick existing weights only; `pip install fonttools brotli` fixes it (add `ufo2ft ufoLib2` for UFO masters).
- **No magick:** no `logo-sheet.sh` and no `composite.sh`. Chrome still renders the PNGs.
- **No chrome:** `kit-export.mjs` falls back to `magick`; `mockups.mjs --png` and `lockup-balance.mjs --png` need Chrome and otherwise leave HTML. Without a rasterizer the scripts write HTML/SVG and say "open it and screenshot".
- **No shell at all** (chat-only app): show every board as an artifact or page in the app, and say once which checks could not be computed.

## Task index

A single task skips the phases but still writes its outcome to `brand/decisions.md`. Script paths are under [Scripts](#scripts).

| I want to… | Read | Run | Done when |
|---|---|---|---|
| Full identity | this file, Full run | the 7 phases | gates G1-G3 pass, score ≥ 20/28 |
| Mood check | [strategy.md](references/strategy.md) §0 | a board of 3 visual poles | the client picks a pole; New or Refresh is logged |
| Palette tune | [color.md](references/color.md) | `palette.mjs scale`, `check`, `info` | every text pair ≥ 4.5:1; one chromatic accent |
| Type pick | [typography.md](references/typography.md) | `type-specimen.mjs` | the client picks from a rendered shortlist |
| Type build (weight, custom face) | typography.md, [type-build.md](references/type-build.md) | `font-weight.py instance`, `coverage` | the coverage board shows no missing or broken glyph |
| Logo balance / lockup | [logo.md](references/logo.md) §4-5 | `lockup-balance.mjs`, one lever per board | the client picks a value; it is logged |
| Small-size proof | logo.md §6 | `logo-sheet.sh` | the mark reads at 16 px and in one colour |
| Spacing and shape | [system.md](references/system.md) | none; render a board | the scale and radius family are written as tokens |
| Flat mockups | [verticals.md](references/verticals.md) §3 | `mockups.mjs` | every mockup inspected; no new decision needed |
| Realistic mockups | verticals.md §4 | `scene.sh`, then `composite.sh` | the real artwork sits on a real-photo scene |
| Asset kit | [deliverables.md](references/deliverables.md) §2 | `kit-export.mjs` | favicons, maskable, social and every logo form exist |
| Tokens | deliverables.md §3-4 | `tokens-build.mjs` | it exits 0 (every text pair passes) |
| Review | [review.md](references/review.md) | the critique checklist and rubric | G1-G3 pass, score ≥ 20/28 |

## Full run

Pick a mode with the client after the mood check, and say which:
- **New:** phases 1-7.
- **Refresh:** list the equity worth keeping (assets people already recognise), treat it as frozen, and run phases 1-7.
- **Extend:** derive a full system from an existing logo or colours. Skip territories and anchor on what exists (`palette.mjs scale --anchor <hex>`). Run phases 1 (short), 5, 6 and 7.

If the project has its own design process (a `design/README.md` or a canvas workflow), follow its order and fit these phases into it.

| Phase | Do | Read | Gate |
|---|---|---|---|
| 1 Strategy | Mine the docs, site and photos; ask at most 8 questions (ask the user, batched); run the mood check before committing the strategy; write `brief.md` | [strategy.md](references/strategy.md) §0-1 | Client picks a mood pole and confirms the brief |
| 2 Audit | Capture 8-12 competitors and 3-5 adjacent brands for real (browser or fetch, not memory); classify cues; write Keep / Break / Borrow | strategy.md §2 | — |
| 3 Bridge | Attribute → decision map; 3-5 candidate ownable assets with a swap test each | strategy.md §3 | — |
| 4 Territories | Up to 3 concept-led directions, each with a hero application at real size; recommend one | strategy.md §4 | Client picks; keep/kill list in `decisions.md` |
| 5 System | Logo family, colour, type, spacing/shape/elevation, devices, icons, imagery, motion | [logo.md](references/logo.md), [color.md](references/color.md), [typography.md](references/typography.md), [system.md](references/system.md) | Logo sheet and contrast matrix pass |
| 6 Applications | Touchpoints by vertical and production limits, including the 2 hardest; flat mockups from tokens; realistic scenes when asked | [verticals.md](references/verticals.md) | No new decisions were needed |
| 7 Review and deliver | Critique and rubric, fix; then `tokens-build.mjs` and `kit-export.mjs`, and the guidelines | [review.md](references/review.md), [deliverables.md](references/deliverables.md) | G1-G3 pass and score ≥ 20/28 |

## Working files and collaboration

Everything lives in the project's `brand/` folder. Create it if it is missing:

```
brand/
  brief.md       strategy, frozen material, sacred facts with their photo paths
  decisions.md   each choice, the alternative it rejected, the reason, the date
  brand.json  kit.json  look.txt   inputs for tokens, kit, mockups and scenes
  boards/        source of every board shown (HTML/SVG)
  logo/  tokens/  mockups/
  archive/       past directions, never deleted
```

- **Boards** are rendered HTML pages. In Cowork or claude.ai, show each as an artifact or page in the app. In Claude Code, open it in the browser or publish it as a page. Save every source in `brand/boards/`.
- **Git:** if the folder is a git repo, commit at each accepted decision with an imperative subject ("Pick the serif shortlist"), and push the branch.
- **Linear:** if the work has a Linear issue (given by the user or named in `brand/README.md`), set it to In Progress when work starts. Post no progress comments: the steps live in `decisions.md` and git. When the work is delivered, post one comment with the outcome, the files and the board links, and set the issue to Done. If the Linear tools are not connected, say so once and carry on.

## Rules that apply throughout

1. **Supplied material first.** The client's logo, fonts, colours, sketches and references are traced, not reinterpreted. In practice clients reject marks invented from nothing and accept marks traced from their own drawing.
2. **Facts before taste, and facts carry their photo.** Every visual choice traces back to the brief: an attribute, a sacred fact (real place, material, architecture, name, heritage) or an audit finding. Every sacred fact in `brief.md` cites the photo path that shows it. Make no building or material claim from an oblique or single photo; ask instead.
3. **Diverge once, then converge.** At most 3 options per round, fewer when the user says so. After round one, write a keep/kill list in `decisions.md`. Never delete a past direction; move it to `brand/archive/`.
4. **Compute, don't eyeball.** Contrast comes from `palette.mjs check`. Small-size legibility comes from `logo-sheet.sh`. Licences and glyph coverage come from the specimen and coverage boards.
5. **Look before you report.** Render at 24 px, 128 px and real size, open the image, list the defects, fix them, and only then show it. Never present a palette, logo or territory you haven't seen rendered.
6. **Few cues, used consistently.** One chromatic accent by default, one tinted neutral, one or two type families, one radius family, one elevation strategy, up to 3 graphic devices. A second chromatic colour needs a named job and a hue-distance check.
7. **No framework defaults.** Never Tailwind indigo or blue, untuned semantic colours, Inter as the whole identity, or a literal category icon. No pure `#fff` or `#000` token: paper and ink are tinted. Any element on the review.md tell list needs a traced reason in `decisions.md`.
8. **No hand-drawn figurative SVG.** Never draw animals, objects or people as SVG paths unless you trace them from a real drawing or photo. Geometric marks and letterforms set in a real font are fine.
9. **Exact values.** Guidelines and tokens carry real values (HEX, OKLCH, px/rem, ms), never adjectives.
10. **Honest limits.** Say what you can't verify: trademark clearance, recognition tests with real people, printed proofs, font licence fine print. List them as human next steps.
11. **Reuse what exists.** Extend the project's token file, brand folder and naming instead of creating parallel ones.

Cite or verify a claim from these references through [sources.md](references/sources.md).

## Scripts

All scripts sit in `scripts/` next to this file; build the full path from the skill's base directory. Each one checks its own dependencies and exits 2 with one line saying what to install.

- `node scripts/palette.mjs scale <hue> <chroma> [--name brand] [--format table|css|json]`: 12-step light and dark OKLCH scales, clamped to sRGB, with a role per step and quick contrast checks. `--anchor <#hex>` pins an existing colour at step 9; `--neutral` builds the tinted neutral, whose light steps keep their tint.
- `node scripts/palette.mjs check <fg> <bg> [...] [--no-fail]`: WCAG 2 ratio with AA/AAA, plus APCA Lc as information. Exits 1 below 4.5:1 unless `--no-fail`.
- `node scripts/palette.mjs info <#hex> [...]`: OKLCH values, a warning near framework defaults, and the hue to compare when two chromatic colours share a view.
- `node scripts/type-specimen.mjs <out-dir> --text "<brand name>" --fonts "<A>,<B>,..." [--files a.ttf,b.otf] [--sizes 16,24,48,96,160] [--png]`: one board per candidate set, side by side at each size, on light and dark, with caps, figures and a source · licence · RFN line. A line too wide is shrunk and labelled real (asked), e.g. 149 (160).
- `python3 scripts/font-weight.py instance <regular> [<heavy>] [--t <0..1>] [--axis tag=value ...] --out <file> [--family "<Name>"] [--keep-incompatible]`: a new weight between two compatible masters (`--t`), or a static instance of a variable font (`--axis wght=650`, repeatable). Refuses incompatible masters. When the parent's licence has a Reserved Font Name, `--family` is required (exit 2 without it) and must not contain that name.
- `python3 scripts/font-weight.py coverage <new-font> <parent-font> <out-dir> [--png] [--advance-threshold 0.08]`: a glyph-by-glyph board at 24 and 128 px (`coverage.svg`, `coverage.json`) that flags missing glyphs and advance changes above the threshold.
- `node scripts/lockup-balance.mjs <lockup.json> <out-dir> --lever gap|ratio|align|icon-gap|mark-size [--values a,b,c] [--png] [--h 40] [--small 8]`: one board that varies a single lever of the lockup (schema in logo.md §4). `--png` needs Chrome.
- `scripts/logo-sheet.sh <out.png> <a.svg> [...]`: ImageMagick 7. Every SVG at 128/64/32/16 px, 16 px enlarged, on dark, in one colour and blurred.
- `node scripts/mockups.mjs <brand.json> <out-dir> [--only ids] [--png] [--list]`: 20 flat mockups from a brand file (format in `assets/brand.example.json`). `logo` takes `lockup`, `mark` and optional `stacked` and `wordmark`; narrow slots (bottle, jar, price tag, key card, 180 px favicon) fit `stacked` to a box when it exists, and the 16/32 px favicons stay the mark. `--png` needs Chrome (exit 2 without). Web, phone, WhatsApp, social, app icon, favicon, business card, letterhead, sign, door plate, wine bottle, jar, wrapping paper, price tag, apron, tote, menu, key card, email signature, slide.
- `scripts/scene.sh <out.png> "<scene>" [--photo p.jpg]... [--look "<text>" | --look-file f] [--ratio 3:2] [reference.png ...]`: one photoreal scene through the Codex CLI, built on real property photos and a shared LOOK. It uses the user's quota: ask first.
- `scripts/composite.sh <scene.png> <artwork.png> <out.png> --quad x1,y1,x2,y2,x3,y3,x4,y4 [--cylinder 0..0.95] [--feather 1.2] [--light 0.8]`: places the real flat artwork on a surface in the scene, so labels stay sharp. The quad is the surface's corners in scene pixels in the order top-left, top-right, bottom-right, bottom-left; `--cylinder` 0.5-0.7 wraps a bottle label; `--light` is how much of the scene's shading is multiplied into the art. ImageMagick 7.
- `node scripts/tokens-build.mjs <brand.json> <out-dir> [--no-fail]`: DTCG `brand.tokens.json` and `tokens.css`; exits 1 when a text role pair is below 4.5:1.
- `node scripts/kit-export.mjs <kit.json> <out-dir>`: every logo form in every ink as SVG and PNG, favicons 16-512, apple-touch, maskable (safe zone 25/32 by default) and a 1200×630 social card (format in `assets/kit.example.json`, paths relative to it). An ink is a hex, a recolour map `{"#old": "#new"}` or `"original"`; favicon and social need an explicit `background` hex. Rasterizes with Chrome, else `magick`; `RASTERIZER=magick` or `none` forces the fallback.

## Handing over

End with a short summary for the user:
- the chosen idea in one line;
- the ownable assets;
- the rubric score and any items that scored 1;
- the files produced;
- the human next steps.

Then post the closing comment on the Linear issue and set it to Done (if there is one), and commit (if `brand/` is a git repo). Publish the guidelines as a page the client can open (an artifact or a site route) when the user wants to share them.
