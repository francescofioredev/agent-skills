# Building a weight

Contents: 1 Build or pick · 2 Interpolate, never redraw · 3 OFL rules · 4 Review before reporting · 5 Handing it to the site · 6 Commands

## 1. Build or pick

- Pick another family first. A missing weight is a reason to look again, not to build: most good families already ship the weight you need.
- Build only when all of these hold:
  - the face is already chosen (sacred, or approved by the client);
  - the weight sits between two weights the designer drew, for example a heavier display cut between Regular and Black;
  - the parent licence allows derivatives (OFL, Apache, or a commercial licence that says so in writing).
- Never extrapolate past the heaviest or lightest master. Never build a weight from a single master.
- If the official masters are not published (only static exports with mismatched outlines), stop and pick another family.

## 2. Interpolate, never redraw

- Use the designer's masters: UFO sources, a variable font, or static masters with compatible outlines.
- Interpolate isotropically: x and y move by the same `t`, and so do advances and kerning. `t` is 0 at the regular master and 1 at the heavy one.
- Never offset outlines, stroke them, apply a synthetic bold, or redraw curves. Offsetting closes counters, blunts joins and rounds off serifs. It changes the design, so it is a new drawing that needs a type designer.
- `font-weight.py instance` refuses masters whose glyphs differ in structure (point count, contour order, components). `--keep-incompatible` accepts up to 10% of glyphs left at the regular master. Every glyph kept that way is a visible weight jump; list them in the report.

## 3. OFL rules

- **Reserved Font Name (RFN).** If the copyright line names an RFN, the modified font must not use that name, in any part of the family name. `font-weight.py` reads it and requires `--family`.
- **Rename everywhere.** Name IDs 1, 2, 3, 4, 6, 16 and 17 get the new name. The script keeps the copyright (0), version (5) and licence (13, 14), and drops STAT and DSIG.
- **Keep the licence.** Ship `OFL.txt` with every copy of the font, including the site's font folder. Keep the original copyright and add your own line.
- **No selling the font on its own.** Bundling it with a site, an app or a document is fine. OFL fonts may be embedded in web pages, PDFs and apps.
- **Apache 2.0.** Keep the licence and the NOTICE file, and mark what you changed. There is no RFN, but rename anyway, so the build is never mistaken for the original.

## 4. Review before reporting

- Run `font-weight.py coverage` against the parent:
  - missing glyphs must be zero;
  - check each flagged advance change, since narrow punctuation often moves more than the default 8% threshold and is still right;
  - every required character must be present (Latin, figures, Italian accents, quotes, € % & @).
- Render a specimen at 3 sizes at least (16, 48 and 160 px) with `type-specimen.mjs`, on light and dark, next to the parent and next to a heavier official weight.
- Open the PNGs and look at:
  - M, K and L;
  - the diagonals in A, V, W and X;
  - curve joins in S, O, C and g;
  - counters in a, e and B;
  - accents on capitals.
- Report the `t` value, the masters used, glyphs kept from a master, the coverage numbers and the PNG paths.

## 5. Handing it to the site

- Hand over the `.ttf` (master copy) and a `.woff2` built from it, plus `OFL.txt`.
- Load the `.woff2` with `@font-face`, `font-display: swap`, and the weight it stands for (`font-weight: 600`, not 400).
- Subset for the web when the full file is heavy. Keep at least Latin and Latin-1 Supplement, the € sign and typographic quotes:

  ```
  pyftsubset Font.ttf --flavor=woff2 --layout-features='*' --unicodes='U+0000-00FF,U+0131,U+0152-0153,U+2013-2014,U+2018-201E,U+2022,U+2026,U+20AC' --output-file=Font-latin.woff2
  ```

- Check the subset against the site's real copy (names, accented words, prices) before shipping, and keep the unsubset `.ttf` in the brand folder.
- Preload only the one face that renders above the fold.

## 6. When fonttools is not enough

`font-weight.py` interpolates masters. It cannot draw a glyph, a wordmark ligature or a fix to one letter. For that, use a font editor, and pick one that keeps the font's OpenType layout (GSUB, GPOS, GDEF) when it saves:

- Fontra: free, open source (GPL-3.0), runs in the browser or as Fontra Pak on macOS, Windows and Linux. `preserve-layout` is `full` (verified 2026-11-02, [changelog](https://fontra.xyz/changelog.html)). Round-trip is `partial`: it opens read-only until you Export as, and drops font info and hinting. Re-check both after export.
- FontCreator: paid; also `full` on `preserve-layout` (verified 2026-10-25).
- Data: [fonteditors.com `editors.json`](https://fonteditors.com/data/editors.json), 11 editors and 81 features, each value with source and date. It is published by High-Logic, maker of FontCreator: treat it as data, not a ranking, and re-read it before choosing.
- The licence rules in section 3 still apply to the edited file: rename under an RFN, keep `OFL.txt`.
- design.how [make-font](https://design.how/skills/make-font.md) measures a font you like, fits it onto an open-licence font, checks it and prints a font book. Read it for the method; its output is a draft until section 4 passes.

## 7. Commands

```
pip install fonttools brotli ufo2ft ufoLib2       # ufo2ft and ufoLib2 only for UFO masters
python scripts/font-weight.py instance Regular.ufo Black.ufo --t 0.28 --family "New Display" --out build/NewDisplay-Regular.ttf
python scripts/font-weight.py instance Family[wght].ttf --axis wght=560 --family "New Display" --out build/NewDisplay-Regular.ttf
python scripts/font-weight.py coverage build/NewDisplay-Regular.ttf Parent-Regular.ttf build/coverage --png
node scripts/type-specimen.mjs build/specimen --text "Brand Name" --fonts "Parent Family" --files build/NewDisplay-Regular.ttf --png
```
