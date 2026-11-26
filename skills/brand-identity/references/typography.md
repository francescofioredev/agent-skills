# Typography

Contents: 1 Choosing faces · 2 Reading character · 3 Personality map · 4 Scale and settings · 5 Sourcing and loading · 6 Overused faces · 7 Candidate list · 8 Procedure

## 1. Choosing faces

**Owner-supplied fonts win.** If the client already uses a face, owns a licence or brings a lettering sample, start from it. Check it against the hard filters (section 8, step 4) and show what fails; replace it only if the client agrees after seeing the failure.

**Shortlist before you pick.** Never name a face as the choice before the client has seen a rendered shortlist: `node scripts/type-specimen.mjs <out-dir> --text "<brand name>" --fonts "<A>,<B>,<C>" --png` puts the candidates side by side at 16-160 px on light and dark. A line too wide for the board is shrunk and labelled with the real size and the asked one, e.g. `149 (160)`; judge that line at its real size. Typography was the largest time sink in past projects because faces were picked from memory and rejected on sight.

**Weights and custom faces** (a heavier cut of an existing face, a custom letter, a renamed fork) follow [type-build.md](type-build.md): interpolate between real masters with `font-weight.py`, review coverage glyph by glyph, and respect OFL Reserved Font Names. Never draw letterforms as SVG paths or in code from scratch; they never match the face's drawing.

- Start from the brand attributes and their "not" list, not from a font list or from what looks nice.
- Default to one well-made family (a superfamily or a wide variable font). Add a second only for a distinct role, such as display or mono. Two families at most, or three if mono has a real job. Every extra family is another download.
- A text face must have regular, italic and bold, low-to-moderate stroke contrast, open apertures and a generous x-height. Display-only faces fail this test.
- Pair by contrasting the category while matching the mood: serif + sans, or humanist + geometric. Match x-height and stroke weight. Never pair two near-identical faces; two similar grotesques look like a mistake.
- Check candidates on Fonts In Use to see how real designers set them and what they pair them with.
- Free vs paid: Butterick discourages most free fonts, while Typewolf and Google Fonts treat curated open-source families as fine. For small budgets, use the best open-source families and reject single-weight or thin-only ones.

## 2. Reading character (conventions, not laws)

- **Contrast.** High contrast reads as fashion, luxury, drama (Didone). Low contrast reads as friendly and utilitarian, and holds up better on screen.
- **Aperture.** Open apertures read as legible and approachable (humanist). Closed apertures read as dense and authoritative (grotesque).
- **x-height.** A large x-height reads as modern and legible at small sizes. A small x-height reads as elegant and classical, and needs more size.
- **Construction.**
  - Geometric (Futura-like): rational, but weak in long text, and the current template default.
  - Humanist: warm, trustworthy.
  - Grotesque: industrial, honest.
  - Neo-grotesque (Helvetica, Inter): neutral, "no voice".
- **Serifs.**
  - Old-style: literary, warm.
  - Transitional: institutional.
  - Didone: fashion, loud.
  - Slab: sturdy, friendly.
  - Soft or wedge contemporary serifs: craft, hospitality.

## 3. Personality map

| Personality | Lean toward | Avoid |
|---|---|---|
| Warm, hospitable, craft | soft or old-style serif display + humanist sans text | cold Didone, template geometric sans |
| Luxury, fashion | high-contrast serif at large size, wide-tracked small caps | rounded faces, heavy slabs |
| Trust, institutional, health | transitional or old-style text serif + clean humanist sans | quirky display faces |
| Tech, precision | grotesque with character + functional mono | Inter on its own |
| Playful, food, youth | chunky or rounded display + simple sans | thin weights |
| Editorial, culture | characterful serif + grotesque | a single flat weight |
| Industrial, sport | condensed grotesque, slab | delicate serifs |
| Calm, wellness | light humanist sans or soft serif, generous leading | high contrast, all caps |

## 4. Scale and settings

- **Scale.** 6-8 steps around a body step. Use a different ratio per viewport: about 1.2 at 360px and 1.25 at 1240px (the Utopia default). Use 1.125 for dense UI and 1.333 or more for editorial heroes only. Generate fluid `clamp()` steps with utopia.fyi rather than writing them by hand.
- **Body.** 16-20px on the web; the Utopia step 0 default runs 18→20px. Keep prose at `max-width: 60-70ch`. The usual web rule is 45-75 characters per line; Butterick allows 45-90.
- **Line-height** falls as size rises:
  - body 1.5-1.6;
  - large text 1.3-1.4;
  - headings 1.1-1.25;
  - display 0.95-1.1.
  For reference, Carbon goes from 14/20 to 92/102.
- **Tracking**, always in em:
  - display -0.01 to -0.03em;
  - body 0;
  - small labels +0.01 to +0.04em;
  - all caps and small caps +0.05 to +0.12em.
  If the family has an `opsz` axis, keep `font-optical-sizing: auto` and apply less manual tightening.
- **Weights.** Use 2-3 (e.g. 400, 500-600, 700). Light weights only at large sizes. Never combine bold and italic. All caps only for strings shorter than one line.
- **Details.**
  - `tabular-nums` for prices, dates and tables;
  - `oldstyle-nums` in running text of warm serifs;
  - `text-wrap: balance` on headings and `pretty` on paragraphs;
  - real small caps only if the font ships them.

## 5. Sourcing and loading

- **Sources.**
  - Google Fonts: OFL, the safest default.
  - Fontshare: free commercial use per its site; read the licence.
  - Velvetyne: open source, experimental; check glyph coverage.
  - Adobe Fonts: subscription, not self-hostable.
  - Retail foundries (Klim, Grilli Type, Commercial Type, Pangram Pangram, Displaay): paid web licences, often priced by pageviews; the most distinctive option.
  Record the licence and source URL for every family.
- **Glyph coverage.** Test every language the brand ships. For Western European languages: `ÀÈÉÌÒÙ àèéìòù ÄÖÜẞ äöüß ÑñÁÉÍÓÚ ¿¡ € «» „“`. Display and free fonts often lack a capital ẞ and some accents.
- **Performance.**
  - WOFF2 only.
  - Preload only 1-2 critical files.
  - Subset with `unicode-range`, after confirming the licence allows subsetting.
  - Use a variable font only when you need 3 or more styles from it.
  - Target roughly 100-150KB of fonts in total (heuristic).
- **Next.js.** `next/font` self-hosts and preloads, generates a size-adjusted fallback by default for Google fonts, and exposes `variable: '--font-x'`. Add `axes: ['opsz']` where the font has it. For local fonts, set `adjustFontFallback` to a same-category system font.
- **Fallbacks.** A metric-matched fallback (`size-adjust`, `ascent-override`, `descent-override`), then a same-category system stack.

## 6. Overused faces

When used as the default, these signal template or AI design: Inter, Roboto, Arial, Open Sans, system-ui alone, Poppins, Montserrat, DM Sans, Space Grotesk, Playfair Display, Plus Jakarta Sans, Raleway, Lato. Fraunces and Instrument Serif are becoming the next defaults. This list drifts over time; the rule behind it doesn't. Never take the first face that comes to mind. Shortlist 3 candidates per role, give each one reason tied to an attribute, and use a listed face only when the brief demands it and the decision log says why.

## 7. Candidate list (verify coverage and licence on the specimen page)

- **Serif:**
  - Google Fonts: Newsreader, Source Serif 4, Literata, Young Serif, Gloock, Bodoni Moda, Cormorant (display only), Libre Caslon, Spectral, Fraunces, Instrument Serif.
  - Fontshare: Gambetta, Erode, Sentient, Boska, Zodiak.
- **Humanist / neutral sans:**
  - Google Fonts: Source Sans 3, Figtree, Albert Sans, Hanken Grotesk, Instrument Sans, Public Sans, Nunito Sans, Atkinson Hyperlegible.
  - Fontshare: Satoshi, General Sans, Switzer.
- **Grotesque with character:** Bricolage Grotesque, Familjen Grotesk, Schibsted Grotesk, Archivo (width axis), Geist.
- **Geometric (use sparingly):** Outfit, Jost, Lexend.
- **Slab:** Zilla Slab, Bitter, Arvo.
- **Mono:** JetBrains Mono, IBM Plex Mono, DM Mono, Geist Mono, Commit Mono.
- **Paid, best in class:**
  - Klim: Tiempos, Söhne, Calibre.
  - Grilli Type: GT Alpina, GT Sectra.
  - Commercial Type: Graphik, Lyon, Canela.
  - Pangram Pangram: Editorial New, Neue Montreal.

## 8. Procedure

1. Write the type brief: attributes, the "not" list, languages, media, budget, and 3 references to avoid.
2. Map attributes to categories (section 3) and decide the roles. Default to 2 roles, 1 family if possible.
3. Shortlist up to 3 candidates per role, skipping section 6, and render them with `type-specimen.mjs` before anyone picks. Supplied fonts enter the shortlist first.
4. Apply the hard filters: glyph coverage, regular + italic + bold for text, tabular figures if prices matter, licence allows web and subsetting.
5. Build a specimen page with real content: the brand name, a real two-line headline, 3 paragraphs at body size, a price table, nav, a button, a caps label and the glyph string. Screenshot it at 360 and 1440px.
6. Run two tests:
   - **Swap test:** replace the faces with Inter. If the page feels the same, the choice has no character.
   - **Squint test:** blur the page. The hierarchy must still read.
7. If a needed weight or glyph is missing, build it per [type-build.md](type-build.md) and run `font-weight.py coverage` before using it.
8. Build the scale (Utopia), then set line-height and tracking per step.
9. Define tokens (`--font-display`, `--font-text`, `--font-mono`, `--step-*`, line-height and tracking per step), load the fonts, and measure CLS and font bytes.
