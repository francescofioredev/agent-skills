# Deliverables: guidelines, asset kit, tokens, voice

Contents: 1 Guidelines outline · 2 Asset kit · 3 Design tokens (DTCG) · 4 Tailwind v4 mapping · 5 Light verbal identity · 6 Gates

## 1. Guidelines outline

Order of sections. Items marked MVP are the minimum for a small business (about 5-10 pages); a small team needs 10-20.

1. **Essence (MVP):** purpose, audience, onliness line, attributes with their limits, design principles. Half a page.
2. **Voice and tone (MVP):** see section 5.
3. **Logo (MVP):** every variant, clear space, minimum sizes (px and mm), the favicon mark.
4. **Logo misuse (MVP):** 4-6 wrong examples shown as images. Showing the wrong way beats describing the right way.
5. **Colour (MVP):** roles, exact values (HEX, OKLCH; Pantone/CMYK if print is real), proportions, and a table of allowed text/background pairs with measured ratios.
6. **Typography (MVP):** families with licence and source, roles, scale, line-height, tracking, fallback stack.
7. **Imagery and icons (MVP):** photo rules with do/don't images, icon style.
8. **Layout:** grid, spacing scale, radius, elevation, graphic devices, motion.
9. **Applications (MVP, 2-3 or more):** proof that the system works on real touchpoints.
10. **UI components** (only for a web product): buttons, inputs and cards mapped to tokens.
11. **Do/don't summary** and an asset index (where files live, who approves exceptions).

Give exact values for everything, never "a warm blue". Treat latitude as a dial, as in GOV.UK's "consistent, not uniform": rules for the fixed core, and stated freedom for the rest. Publish the guidelines as a page people can open (an HTML artifact or a site route), and keep a markdown source in the repo.

## 2. Asset kit

```
brand/
  brief.md  decisions.md  guidelines.md
  tokens/brand.tokens.json   tokens/tokens.css
  logo/svg/{name}_{primary|stacked|mark|wordmark}_{color|black|white}.svg
  logo/png/ same names, _512 and @2x, transparent
  logo/pdf/ print vectors (CMYK/Pantone only if printing)
  icons/ favicon.svg, favicon.ico (16/32/48), apple-touch-icon.png (180), icon-192.png, icon-512.png, icon-maskable-512.png (mark inside a 25/32 circle)
  social/ avatar_1080.png (safe inside a circle), og-default.png (1200x630)
  fonts/FONTS.md   licence + source URL per family
```

**Build it, don't hand-write it.** Phase 7 runs two scripts from the brand file, so every value in the kit traces back to one source:
- `node scripts/tokens-build.mjs brand/brand.json brand/tokens` writes `brand.tokens.json` (DTCG) and `tokens.css`. It exits 1 when a text role pair is under 4.5:1 (`--no-fail` reports only); fix the colour in the brand file and rerun, never patch the output.
- `node scripts/kit-export.mjs brand/kit.json brand` writes every logo form × ink as SVG and PNG, the favicons (16-512, apple-touch, maskable with the mark inside a 25/32 circle) and the social images. Start `kit.json` from `assets/kit.example.json`; paths in it are relative to the file. Each ink is a hex (every fill and stroke repainted), a recolour map `{"#old": "#new"}` for multi-colour logos, or `"original"`. `favicon` and `social` name a form and an ink and need an explicit `background` hex; the script does not guess one. It rasterizes with Chrome, else ImageMagick; `RASTERIZER=magick` skips Chrome and `RASTERIZER=none` writes the SVGs and `kit-preview.html` only.

Open the favicons, the maskable icon and the social images before handing over. Hand-edit an exported file only for a one-off the scripts cannot make, and log it in `decisions.md`.

Adapt this to the repo's existing conventions. Kebab-case or snake_case, but one scheme only, with no spaces. If the project already has a `brand/` or design folder, use it.

## 3. Design tokens (DTCG 2025.10)

The DTCG Format Module 2025.10 is the first stable version, announced on 28 October 2025. A later preview draft says not to implement it, so target 2025.10.

Rules:
- `$value` is required.
- `$type` is inherited from the group or the alias target, never inferred.
- Aliases are written `"{group.token}"`.
- Dimensions are `{value, unit}`.
- Colours are `{colorSpace, components, hex?}`.

Style Dictionary v4 reads DTCG, but the 2025.10 colour objects are still in progress for v5, so check the version before relying on object colours.

Tiers: primitive → semantic → component. A brand deliverable ships primitives and semantic tokens; component tokens only if there is UI.

```json
{
  "color": {
    "$type": "color",
    "sea": {
      "9":  { "$value": { "colorSpace": "srgb", "components": [0.078, 0.380, 0.451], "hex": "#146173" } },
      "2":  { "$value": { "colorSpace": "srgb", "components": [0.929, 0.969, 0.980], "hex": "#EDF7FA" } }
    },
    "stone": {
      "12": { "$value": { "colorSpace": "srgb", "components": [0.129, 0.110, 0.090], "hex": "#211C17" } },
      "1":  { "$value": { "colorSpace": "srgb", "components": [0.961, 0.941, 0.902], "hex": "#F5F0E6" } }
    },
    "solid-brand": { "$value": "{color.sea.9}", "$description": "Primary action fill" },
    "on-brand":    { "$value": "{color.stone.1}" },
    "bg-app":      { "$value": "{color.stone.1}" },
    "text-strong": { "$value": "{color.stone.12}" }
  },
  "font": {
    "family": {
      "$type": "fontFamily",
      "display": { "$value": ["Newsreader", "Georgia", "serif"] },
      "text":    { "$value": ["Albert Sans", "system-ui", "sans-serif"] }
    }
  },
  "space": {
    "$type": "dimension",
    "4": { "$value": { "value": 1, "unit": "rem" } },
    "8": { "$value": { "value": 2, "unit": "rem" } }
  },
  "radius": { "$type": "dimension", "md": { "$value": { "value": 0.75, "unit": "rem" } } },
  "motion": {
    "duration": { "$type": "duration", "base": { "$value": { "value": 240, "unit": "ms" } } },
    "ease":     { "$type": "cubicBezier", "out": { "$value": [0.2, 0.8, 0.2, 1] } }
  }
}
```

The values are illustrative. Keep `components` and `hex` consistent.

## 4. Tailwind v4 mapping

`@theme` variables become utilities by namespace: `--color-*`, `--font-*`, `--text-*`, `--font-weight-*`, `--radius-*`, `--shadow-*`, `--spacing`, `--ease-*`, `--animate-*`. `--color-*: initial;` removes the default palette so off-brand colours can't sneak in. Use `@theme inline` for semantic aliases that reference other variables. Dark mode swaps semantic variables under a selector or media query, never the primitives.

```css
@import "tailwindcss";
@theme {
  --color-*: initial;
  --color-sea-9: oklch(45.7% 0.075 217.9);
  --color-stone-1: oklch(95.6% 0.014 84.6);
  --color-stone-12: oklch(23% 0.012 67.2);
  --font-display: "Newsreader", Georgia, serif;
  --font-text: "Albert Sans", system-ui, sans-serif;
  --radius-md: 0.75rem;
}
@theme inline {
  --color-solid-brand: var(--color-sea-9);
  --color-bg-app: var(--color-stone-1);
  --color-text-strong: var(--color-stone-12);
}
```

If the project already has a token file (for example seed tokens in a global stylesheet), extend that file rather than creating a parallel one.

## 5. Light verbal identity

- 3-4 voice attributes, each written as "We are X, not Y", with one sample line per attribute and a short banned-words list.
- A tone table by context: marketing, transactional (booking confirmation), support, error or complaint. The voice stays constant and the tone adapts (Mailchimp's model).
- Swap-test the sample lines against competitors, as you do for visuals.
- Naming and taglines only if asked.

## 6. Gates before handing over

- Every file named in the guidelines exists on disk.
- Every logo SVG has outlined text, a viewBox and no rasters.
- `tokens-build.mjs` ran clean on the final brand file: tokens parse, no broken aliases, every text pair at 4.5:1 or an owner override logged.
- The contrast matrix passes.
- No hex or px value in the applications is missing from the tokens. Grep the applications for hex colours and compare them with the token file.
