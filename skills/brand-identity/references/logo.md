# Logo system

Contents: 1 Choosing the type of mark · 2 What makes it strong · 3 Drawing it as SVG · 4 The logo family and lockup balance · 5 Clear space, sizes, placement, misuse · 6 Testing

## 1. Choosing the type of mark

Types:
- wordmark (the name in drawn type);
- lettermark (initials);
- pictorial symbol;
- abstract symbol;
- emblem (text inside a badge);
- combination (symbol + wordmark);
- flexible identity (a fixed core with a varying frame, e.g. MIT Media Lab).

Rule: a new business with an unfamiliar name needs a combination mark or a strong wordmark. A symbol alone works only after years of exposure; Mastercard's symbol was recognised without the name by 81% of people after decades of use. An emblem fails at small sizes unless it has a simplified companion.

## 2. What makes it strong

- Rand's criteria: distinctive, visible, adaptable, memorable, universal, durable, timeless. "The principal role of the logo is to identify, and simplicity is its means."
- The common summary of Chermayeff & Geismar's approach is appropriate, distinctive, simple. It comes from secondary sources, so don't quote it as the book's wording.
- A mark earns its meaning through use. Don't over-explain the concept or cram a story into the drawing.
- Avoid literal category icons, which competitors can use too (a bed for a hotel, a house for real estate, a globe, a leaf and hand, a swoosh).

## 3. Drawing it as SVG

**Supplied sketch → trace.** When the client gives a sketch, drawing, old sign or logo, trace it: place the image under the SVG at low opacity, follow its proportions, and clean only the line (even strokes, true curves, closed paths). Keep its quirks; they are why the client recognises it. Show the trace over the original before anything else. In practice clients reject marks invented from nothing and accept marks traced from their own drawing.

**No hand-drawn figurative SVG.** Do not draw animals, objects, plants or people as paths from your own idea of them; they come out stiff and generic. A figurative mark is traced from a real drawing or photo, or it is commissioned from an illustrator (list it as a human next step). Geometric marks and letterforms set in a real font are fine.

1. Start from the concept sentence and one sacred fact (place, material, gesture, letterform). Sketch at least 3 concepts as SVG and kill the generic ones in writing.
2. Build on a grid with a few primitives: circles, rects and arcs, plus paths with few nodes. Keep angles at 45/30/60°, one stroke weight, a small set of radii, and coordinates rounded to integers or halves. Use a fixed viewBox (e.g. `0 0 64 64` for a symbol, `0 0 240 64` for a horizontal lockup).
3. Correct by eye after the grid:
   - round shapes overshoot the baseline and cap height slightly (heuristic: 1-3%);
   - a triangle looks bigger than a circle of the same height;
   - counters and gaps need more room than the geometry suggests.
4. Wordmark: choose the face through the typography reference, then adjust the kerning by eye and fix awkward pairs. Convert the text to paths; never ship live `<text>`.
5. Use flat fills, at most 2 colours, no gradients or shadows, no hairlines that vanish small. Use `fill="currentColor"` for the one-colour versions.
6. Build hygiene: a `viewBox`, no embedded rasters, no clip-path hacks, no stray transforms on top of transforms when you can avoid them.

## 4. The logo family and lockup balance

Ship all of these:
- the primary lockup (usually horizontal);
- a stacked lockup for square and narrow formats (labels, bottle necks, tags, vertical banners, avatars with the name); `mockups.mjs` fits `logo.stacked` into those slots when it exists;
- a compact version (symbol only or wordmark only);
- a favicon or avatar mark;
- a one-colour dark version;
- a one-colour light (reversed) version;
- a rule for logos on photos.

The favicon and avatar mark is drawn separately: a simplified mark that shares the logo's DNA, not the logo shrunk. Give it generous gaps and no fine detail. Clear space can differ per variant; symbol-only marks often need more room.

**Lockup balance, one lever at a time.** A lockup has five levers. Between the mark and the name: `icon-gap` and `mark-size`. Between the name and a secondary line (tagline, place, year): `gap`, `ratio` and `align` (left, center, right, or span to the name's width). Change one lever per board with `lockup-balance.mjs <lockup.json> <out-dir> --lever icon-gap --values 0.3,0.45,0.6`, show the board at real size, let the client pick, log the value, then move to the next lever. Changing two at once makes the pick impossible to read.

`lockup.json`, with paths relative to it and every number in H:
- `mark`: the symbol SVG.
- `wordmark`: an SVG path, `{"svg": "...", "capHeight": 120}`, or live text `{"text", "font", "weight", "style", "tracking"}`, where `font` is a font file or an installed family.
- `secondary`: optional, same shapes as `wordmark`. `gap`, `ratio` and `align` need it.
- `position` (`below` or `above`, for the secondary line) and `layout` (`horizontal` or `stacked`).
- `base`: the fixed values, `{"gap": 0.2, "ratio": 0.6, "align": "left", "iconGap": 0.45, "markSize": null}`; `null` sizes the mark to the name block (2 H in a stacked layout).
- `colors`: `{"light": {"bg", "ink"}, "dark": {"bg", "ink"}}`, and `recolorDark` (default true) to repaint the SVGs in the dark ink.

H is the wordmark's cap height. For an SVG wordmark it is the whole SVG height unless `capHeight` gives the cap height in SVG units, so pass it when the drawing has ascenders, descenders or accents. `--h` sets H in pixels for the real-size row (default 40) and `--small` the small row (default 8).

## 5. Clear space, sizes, placement, misuse

- Clear space: one consistent unit derived from the mark, such as the x-height of the wordmark or the height of the symbol's main element. Brands differ: eBay uses the x-height, Google the height of its "S", Foleon half the symbol height.
- Minimum sizes also differ by brand (eBay 24px; Google 80-130px). A safe default for a new brand:
  - full lockup ≥ 24px high on screen and ≥ 15mm wide in print;
  - favicon-grade mark at 16px;
  - avatars at 32px or more.
  Set your own sizes after the test sheet shows where the mark breaks.
- **Placing a mark in a container** (avatar circle, app tile, favicon):
  - A mark cut from a circle (arcs, waves or a horizon trimmed by a circle) is placed on that circle, not centred on its bounding box. Make its hidden circle concentric with the container. It will sit low in the box, and that is correct: centring the bounding box makes it float.
  - **Ring rule:** keep a clear ring between the mark and the container edge; the mark never touches it. Set the hidden circle to one fixed fraction of the container radius, log it, and use it everywhere.
  - **Maskable icons** (Android, PWA) are full-bleed squares the platform crops. The W3C safe zone is a centred circle 80% of the icon wide; put the mark inside a circle of 25/32 (78%) of the width so no mask clips it. `kit-export.mjs` uses 25/32 by default.
- Colour versions: each must reach at least 3:1 against its intended backgrounds (SC 1.4.11).
- Misuse list, shown as images:
  - stretching or skewing;
  - rotating;
  - recolouring outside the palette;
  - effects (shadow, outline, gradient);
  - rearranging the lockup;
  - placing it on busy or low-contrast backgrounds;
  - cropping;
  - retyping it in another font.

## 6. Testing (run every time, look at the result)

`scripts/logo-sheet.sh out.png mark.svg [lockup.svg ...]` renders every SVG on one sheet:
- at 128, 64, 32 and 16px;
- 16px enlarged 6× to show the pixels;
- on dark;
- in one colour, black and white;
- blurred (squint test).

Open the PNG and judge it: list what breaks, fix it, rerun, and only then show it.

Pass criteria:
- you can describe the mark in one sentence and could draw it from memory;
- the silhouette and key negative space survive the blur and 16px (or the favicon mark does);
- it works in one colour;
- it can't be mistaken for a known mark (run a reverse image or name search where possible, and flag trademark clearance to the human; you can't verify it yourself);
- the "strip the logo" test passes: cover the logo on an application, and colour, type, shape and imagery should still say who it is.
