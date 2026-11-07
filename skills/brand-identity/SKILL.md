---
name: brand-identity
description: >-
  Create, refresh or extend a brand identity the way identity designers do. Runs a light strategy (onliness, attributes with limits, sacred facts), a competitor visual audit, three concept territories, and then the full system: logo family, OKLCH colour scales with computed contrast, type system, spacing, shape, devices, imagery, motion. It also produces guidelines, an asset kit and DTCG design tokens. Bundled scripts build tonal scales, check WCAG/APCA contrast and render logo proof sheets at 16-128px. Use when asked to create or redo a brand, logo, visual identity, brand guidelines, colour palette (primary, secondary, accent, neutrals), brand typography or font pairing, or design tokens from a brand, or when a design phase needs a brand system before pages are built. Triggers include "brand identity", "branding", "logo", "palette", "brand colours", "typography for the brand", "brand guidelines", "brand book", "visual identity", "rebrand", "identità visiva", "palette colori", "logo nuovo".
---

# Brand identity

Make the brand the way a studio would: strategy first, concept second, system third, and proof last. The usual AI failure is jumping straight to a palette and a font, which lands on the category average. Every phase below exists to prevent that.

## Modes

Pick one at the start and say which you picked.

- **New:** phases 1-7.
- **Refresh:** first list the existing equity worth keeping (assets people already recognise). Then run phases 1-7, treating that equity as sacred facts.
- **Extend:** derive a full system from an existing logo or colours. Skip territories and anchor on what exists (`palette.mjs scale --anchor <hex>`). Run phases 1 (short), 5, 6 and 7.

If the project has its own design process (for example a `design/README.md` or a canvas workflow), follow its order and fit these phases into it.

## Workflow

Keep two files from the start, in the project's brand folder (`brand/` by default):
- `brief.md`: the strategy;
- `decisions.md`: each major choice, the alternative it rejected, and the reason.

| Phase | Do | Read | Gate |
|---|---|---|---|
| 1 Strategy | Mine the existing docs, site and photos; ask at most 8 questions (AskUserQuestion, batched); write `brief.md` | [strategy.md](references/strategy.md) §1 | User confirms the brief |
| 2 Audit | Capture 8-12 competitors and 3-5 adjacent brands for real (browser or fetch, not memory); classify cues; write Keep / Break / Borrow | strategy.md §2 | — |
| 3 Bridge | Attribute → decision map; 3-5 candidate ownable assets with a swap test each | strategy.md §3 | — |
| 4 Territories | 3 concept-led directions, each with a hero application rendered at real size; recommend one | strategy.md §4 | User picks; record it in `decisions.md` |
| 5 System | Logo family, colour, type, spacing/shape/elevation, devices, icons, imagery, motion | [logo.md](references/logo.md), [color.md](references/color.md), [typography.md](references/typography.md), [system.md](references/system.md) | Logo sheet and contrast matrix pass |
| 6 Applications | Pick touchpoints by vertical and production limits, including the 2 hardest; build flat mockups from tokens; optional realistic scenes | [verticals.md](references/verticals.md) | No new decisions were needed |
| 7 Review and deliver | Critique + rubric, fix, then guidelines, asset kit, tokens | [review.md](references/review.md), [deliverables.md](references/deliverables.md) | Gates G1-G3 pass and score ≥ 20/28 |

Render visual work and look at it before showing it. Make an HTML page or canvas, screenshot it in a browser, and open the image. Never present a palette, a logo or a territory you haven't seen rendered.

## Scripts

All scripts sit in `scripts/` next to this file; build the full path from the skill's base directory.

- `node scripts/palette.mjs scale <hue> <chroma> [--name brand] [--format table|css|json]`: 12-step light and dark OKLCH scales, clamped to sRGB, with a role per step and quick contrast checks.
- `node scripts/palette.mjs scale --anchor <#hex>`: pins an existing brand colour at step 9.
- Add `--neutral` for the tinted neutral scale: the chroma stays nearly constant, so the light steps keep their tint instead of turning pure grey.
- `node scripts/palette.mjs check <fg> <bg> [...]`: WCAG 2 ratio with AA/AAA results, plus APCA Lc as information. Exits 1 if any pair is below 4.5:1.
- `node scripts/palette.mjs info <#hex> [...]`: converts to OKLCH and warns when a chromatic colour sits too close to a framework default (Tailwind, Bootstrap, Material).
- `scripts/logo-sheet.sh <out.png> <a.svg> [...]`: needs ImageMagick 7. Renders every SVG on one sheet at 128/64/32/16px, 16px enlarged, on dark, in one colour black and white, and blurred. Open the PNG with Read and judge it.
- `node scripts/mockups.mjs <brand.json> <out-dir> [--only ids] [--png] [--list]`: builds 20 flat application mockups from a brand file (format in `assets/brand.example.json`) and screenshots them with headless Chrome. Mockups include web, phone, WhatsApp, social, app icon, favicon, business card, letterhead, sign, door plate, wine bottle, jar, wrapping paper, price tag, apron, tote, menu, key card, email signature and slide. This is the verification layer.
- `scripts/scene.sh <out.png> "<scene>" [reference.png ...]`: one photoreal mood scene from ChatGPT's image model through the Codex CLI (ChatGPT login, no API key). Pass a flat mockup crop as reference so the real artwork is used. It is illustrative only and uses the user's quota, so ask before running it.

## Rules that apply throughout

1. **Facts before taste.** Every visual choice traces back to the brief: an attribute, a sacred fact (real place, material, architecture, name, heritage), or an audit finding. If the only reason is "it looks nice", find a real reason or drop it.
2. **Divergence before convergence.** Make 3 options wherever a choice shapes the identity: territories, mark concepts, type candidates per role. Kill the weak ones in writing.
3. **Compute, don't eyeball.** Contrast comes from `palette.mjs check`. Small-size legibility comes from `logo-sheet.sh`. Licences and glyph coverage come from the specimen page.
4. **Few cues, used consistently.** One brand hue, one tinted neutral, one or two type families, one radius family, one elevation strategy, up to 3 graphic devices. Consistency is how a new brand earns fame.
5. **No framework defaults.** Never use Tailwind indigo or blue, `#000`/`#fff` tokens, untuned semantic colours, Inter as the whole identity, or a literal category icon. Any element on the review.md tell list needs a traced reason in `decisions.md`.
6. **Exact values.** Guidelines and tokens carry real values (HEX, OKLCH, px/rem, ms), never adjectives.
7. **Honest limits.** Say what you can't verify: trademark clearance, recognition tests with real people, printed proofs, font licence fine print. List them as human next steps.
8. **Reuse what exists.** Extend the project's existing token file, brand folder and naming conventions instead of creating parallel ones.

Cite or verify a claim from these references through [sources.md](references/sources.md).

## Handing over

End with a short summary for the user:
- the chosen idea in one line;
- the ownable assets;
- the rubric score and any items that scored 1;
- the files produced;
- the human next steps.

Publish the guidelines as a page the client can open (an HTML artifact or a site route) when the user wants to share them.
