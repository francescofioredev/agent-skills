# Colour

Contents: 1 Choosing the brand hue · 2 Roles and proportions · 3 Building scales · 4 Contrast and accessibility · 5 Dark mode · 6 Print and tokens · 7 Procedure

## 1. Choosing the brand hue

- Colour psychology ("blue = trust") is a weak prior, never a justification. There are measurable associations (Labrecque & Milne: red reads exciting, blue competent), but they vary by culture (Jonauskaite et al., 30 nations).
- Distinctiveness beats meaning. Plot the dominant hues of competitors from the audit, then pick a hue at least 30° (OKLCH h) from their cluster. Alternatively, break the cluster by lightness, chroma or pairing rather than by hue.
- Draw the hue from a sacred fact: the real sea, stone, plaster, tile, citrus or soil of the place, or the product's material. Sample real photos with `palette.mjs info` and don't invent from the name.
- Chroma follows personality (heuristic):
  - 0.05-0.10 reads calm and premium;
  - 0.12-0.18 reads friendly;
  - 0.20+ reads loud and youthful.
- Never copy a colour another brand in the same category owns, such as Tiffany 1837 in jewellery.
- Run `palette.mjs info <hex>`. If it reports that the colour is too close to a framework default (Tailwind indigo/blue, Bootstrap primary, Material baseline purple), move it.

## 2. Roles and proportions

- A complete UI palette needs only:
  - one chromatic accent (the brand hue), by default;
  - one tinted neutral (chroma 0.005-0.02, at the brand hue or its warm/cool counterpart);
  - four semantic hues: success ~150, warning ~80, danger ~25, info ~240.
- **One chromatic accent by default.** Everything else is tinted neutral: paper, ink, surfaces, lines. Add a second chromatic colour only when it has a named job (a product line, a print-only spot) and the client asks for it. If more than 2 chromatic brand colours are visible on one screen, the design reads as unsystematic.
- **Hue-distance check** before two chromatic colours share a view. Run `palette.mjs info <a> <b>` and compare their OKLCH h, L and C. Heuristic: at similar L and C, hues roughly 60-150° apart compete instead of supporting each other. Fix it by pushing one toward a neutral (C below ~0.04), by separating their lightness clearly, or by never placing them in the same view. Render the pair at real proportions and show it before committing; a clash that the numbers miss is still a clash.
- Keep two palettes:
  - an **identity palette** of 3-6 named colours with print specs, for the logo, print and signage;
  - a **UI palette** of tonal scales derived from the identity palette.
  The brand swatch maps to scale step 9.
- Proportions: 60-30-10 is a heuristic borrowed from interior design, not a standard. For web, a sensible split is about 85-90% neutrals and surfaces, 8-12% brand colour, and 3% or less accent. Expressive surfaces (hero, photography, illustration) can be bolder; functional UI (text, borders, states) stays restrained.
- No pure `#000` or `#fff` tokens, including `paper`, `onBrand` and `white` roles. Tinted near-black and near-white look designed; pure values look like defaults. `tokens-build.mjs` reads these from the brand file, so fix them there.
- Tune the semantic colours to the brand's lightness and chroma band. Never ship `#22c55e` / `#ef4444` unchanged.

## 3. Building scales

- Author in OKLCH, never HSL. HSL lightness is not perceptual (the same L reads very differently for yellow and blue). OKLCH keeps hue stable where CIE LCH drifts. OKLCH still does not guarantee contrast, so always compute it.
- Use 12 steps with fixed roles (Radix model):

| Step | Role | Step | Role |
|---|---|---|---|
| 1 | app background | 7 | border, interactive |
| 2 | subtle background | 8 | strong border, focus ring |
| 3 | component background | 9 | solid, the brand swatch |
| 4 | hover | 10 | solid hover |
| 5 | active / selected | 11 | low-contrast text |
| 6 | subtle border | 12 | high-contrast text |

- Lightness targets (light mode, OKLCH L): .985 .967 .94 .912 .882 .846 .80 .74 .64 .60 .49 .28. Dark mode: .17 .205 .245 .28 .315 .355 .405 .48 .64 .69 .80 .94.
- Chroma follows a bell curve: low in the tints, peaking at steps 8-10, eased at step 12 so text never looks neon. Hue drifts a few degrees warm in light tints and cool in deep shades. Yellows and oranges need less chroma when dark, or they turn olive or brown.
- Clamp chroma to the sRGB gamut at every step (the script bisects for this). P3 values only inside `@media (color-gamut: p3)` with an sRGB fallback.
- `palette.mjs scale --anchor <hex>` pins an existing brand colour at step 9 and keeps the scale monotonic. In dark mode it lifts a dark anchor to L 64% and prints a note.

## 4. Contrast and accessibility

- WCAG 2.2 is the gate. Text needs 4.5:1. Large text (≥24px, or ≥18.5px bold) and UI components or meaningful graphics need 3:1. Ratios are not rounded, so 4.49 fails. Logotypes are exempt.
- APCA is an informational extra only. It was removed from the WCAG 3 drafts, and WCAG 3 has no settled contrast algorithm. Commonly cited targets are Lc 75+ for body text, 60 minimum, and 45 for large text; secondary sources disagree.
- Build a contrast matrix: every text token × every surface it may sit on, plus text-on-brand, link, focus ring and the semantic pairs, in light and dark. Run `palette.mjs check fg bg ...`; it exits 1 on any failure below 4.5.
- White text on step 9 often fails (around 3.2-3.6:1 at L 0.64). Either darken the solid to L ≈ 0.55 or lower, or use the scale's step 12 as the text on it.
- Step 8 borders usually reach only 2-3:1 against the background. Controls that need 3:1 non-text contrast use step 9 or a darker border.
- Never use colour as the only signal (SC 1.4.1). Pair states with an icon, text or underline. Separate semantic colours by lightness, not only by hue. Check protan, deutan and tritan simulation in DevTools.

## 5. Dark mode

Build its own scale; don't invert the light one. Surfaces lift one step per elevation layer. Never use `#000` (use around L .17) and never pure white body text. Lower chroma and raise lightness for accents, then re-run the full contrast matrix.

## 6. Print and tokens

- Screen colour: HEX as the universal fallback, OKLCH for authoring.
- Print colour: a Pantone spot as the master, plus Pantone's own published CMYK, with coated or uncoated stated. CMYK has a smaller gamut, so vivid oranges, greens, electric blues and purples go dull. Keep brand chroma moderate (heuristic: OKLCH C < ~0.15 is mostly safe) or record the print shift. Never convert to CMYK from the app. Get a physical proof.
- Tokens: primitives (`brand-1..12`, `neutral-1..12`) feed semantic tokens (`bg-app`, `bg-subtle`, `border-strong`, `solid-brand`, `text-muted`, `text-strong`, `on-brand`, `danger-solid`…). Components consume semantic tokens only, so a theme switch changes the mapping, not the components. Don't use literal names like `--blue` for the brand.
- Document every token with its purpose, allowed pairs with measured ratios, light and dark values, and a print equivalent for identity colours.

## 7. Procedure

1. From the brief: list the attributes, the competitor hues and the place cues; sample real photos with `info`.
2. Choose the hue (gap + sacred fact) and the chroma peak (personality), then run `info` against the framework defaults. If the client supplied a colour, it is the anchor (`--anchor`), not a suggestion.
3. Choose the neutral hue and set C ≈ 0.01.
4. Run `palette.mjs scale <h> <c> --name brand`, or `--anchor <hex>`. Run the neutral with `--neutral`, which keeps its tint in every step instead of fading to grey. Then run for the semantic hues at chroma 0.10-0.15.
5. Map the primitives to semantic tokens for light and dark.
6. Run the contrast matrix and fix failing steps in L increments of ±0.02.
7. If a second chromatic colour exists, run the hue-distance check. Check proportions on a rendered page (brand + accent ≤ ~15% of the area). Then run the squint test, grayscale and CVD simulation.
8. Export with `tokens-build.mjs` (HEX + OKLCH, DTCG and CSS), plus Pantone/CMYK for identity colours if print is real.
