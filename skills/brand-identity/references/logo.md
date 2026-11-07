# Logo system

Contents: 1 Choosing the type of mark · 2 What makes it strong · 3 Drawing it as SVG · 4 The logo family · 5 Clear space, sizes, misuse · 6 Testing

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

1. Start from the concept sentence and one sacred fact (place, material, gesture, letterform). Sketch at least 3 concepts as SVG and kill the generic ones in writing.
2. Build on a grid with a few primitives: circles, rects and arcs, plus paths with few nodes. Keep angles at 45/30/60°, one stroke weight, a small set of radii, and coordinates rounded to integers or halves. Use a fixed viewBox (e.g. `0 0 64 64` for a symbol, `0 0 240 64` for a horizontal lockup).
3. Correct by eye after the grid:
   - round shapes overshoot the baseline and cap height slightly (heuristic: 1-3%);
   - a triangle looks bigger than a circle of the same height;
   - counters and gaps need more room than the geometry suggests.
4. Wordmark: choose the face through the typography reference, then adjust the kerning by eye and fix awkward pairs. Convert the text to paths; never ship live `<text>`.
5. Use flat fills, at most 2 colours, no gradients or shadows, no hairlines that vanish small. Use `fill="currentColor"` for the one-colour versions.
6. Build hygiene: a `viewBox`, no embedded rasters, no clip-path hacks, no stray transforms on top of transforms when you can avoid them.

## 4. The logo family

Ship all of these:
- the primary lockup (usually horizontal);
- a stacked lockup for square contexts;
- a compact version (symbol only or wordmark only);
- a favicon or avatar mark;
- a one-colour dark version;
- a one-colour light (reversed) version;
- a rule for logos on photos.

The favicon and avatar mark is drawn separately: a simplified mark that shares the logo's DNA, not the logo shrunk. Give it generous gaps and no fine detail. Clear space can differ per variant; symbol-only marks often need more room.

## 5. Clear space, sizes, misuse

- Clear space: one consistent unit derived from the mark, such as the x-height of the wordmark or the height of the symbol's main element. Brands differ: eBay uses the x-height, Google the height of its "S", Foleon half the symbol height.
- Minimum sizes also differ by brand (eBay 24px; Google 80-130px). A safe default for a new brand:
  - full lockup ≥ 24px high on screen and ≥ 15mm wide in print;
  - favicon-grade mark at 16px;
  - avatars at 32px or more.
  Set your own sizes after the test sheet shows where the mark breaks.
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

Open the PNG with Read and judge it.

Pass criteria:
- you can describe the mark in one sentence and could draw it from memory;
- the silhouette and key negative space survive the blur and 16px (or the favicon mark does);
- it works in one colour;
- it can't be mistaken for a known mark (run a reverse image or name search where possible, and flag trademark clearance to the human; you can't verify it yourself);
- the "strip the logo" test passes: cover the logo on an application, and colour, type, shape and imagery should still say who it is.
