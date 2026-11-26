# Review: generic tells, critique, rubric

Run the critique at the end of every phase. Run the full rubric before presenting the system.

## Why AI identities look generic

The model picks the most common answer, so its output sits at the statistical mean of the category, the least distinctive point. It skips strategy and starts from a palette or a font. It invents colour values without checking contrast, and it calls things "distinctive" without testing them.

Tells, when they appear by default rather than by decision:
- purple-blue or soft mesh gradients;
- pastel "wellness" palettes;
- floating blobs or orbital swooshes;
- default Tailwind indigo or blue;
- pure grey neutrals with #000 text on #fff;
- Inter or another neutral sans as the whole identity;
- literal category icons;
- "modern minimal" offered as a description;
- symmetrical marks with no idea behind them;
- cream + serif + terracotta "Mediterranean";
- near-black + acid accent "tech";
- eyebrow labels and 01/02/03 numbering on every section;
- identical rounded card grids.

Any element on this list is allowed only when `decisions.md` traces it to a sacred fact and the audit shows it isn't the category default. The list drifts over time; the rule behind it doesn't.

## Critique checklist (each phase)

- **Swap test:** put a competitor's name on it. Does it still fit? Then it fails.
- **Concept test:** state the idea in one line. Does it generate the system by rule?
- **Attribute test:** each attribute is visibly present, and each "not" is absent.
- **Ownable assets:** 3-5 assets exist, are used consistently, and don't look like the category.
- **MAYA:** recognisably in the category, unmistakably not a competitor.
- **Small and single-colour test:** see `logo-sheet.sh`.
- **System test:** 5+ applications made from rules with no new decisions.
- **Taste last:** say which judgements are subjective.

## Rubric (before presenting)

**Look before you report.** Before anything reaches the user, render it and look at it yourself: the mark at 24 px and 128 px, every board and mockup at real size. List the defects you see (clipped text, a mark floating off centre, a low-contrast pair, a misspelt word), fix them, rerun, and only then show it. A board shown with a defect you could have seen costs the client's trust and a round.

**Gates** (any failure blocks):
- **G1** All defined text/surface pairs pass WCAG AA in light and dark, computed with `palette.mjs check`, not eyeballed.
- **G2** The logo or favicon mark reads at 16px and in one colour, judged on the rendered sheet.
- **G3** Every referenced asset exists, and the tokens have no broken aliases.

**Owner override.** The owner's explicit pick may override a G1 or G2 failure (a supplied colour that misses AA on one surface, a frozen mark that blurs at 16px). Show the failure with its number, offer the nearest fix, and if they keep their pick, log it in `decisions.md` with the measured value, the gate it fails and their words. Then restrict the failing use in the guidelines (e.g. "brand on paper: large text only"). G3 is never overridden.

**Scored**, 0 (fail), 1 (weak) or 2 (pass) each. Present only at 20/28 or more, and say which items scored 1.

1. Fit to the brief: built from the subject, the audience and the sacred facts, not from defaults.
2. Distinctiveness: swap test against 3 real competitors.
3. Ownable core: one memorable element used consistently.
4. Simplicity: holds at blur, 16px, one colour and reversed.
5. Palette: roles limited, proportions stated, not a framework default.
6. Type: a deliberate pairing, a scale, a verified licence, not on the overused list without a reason.
7. Flexibility: shown on 5+ touchpoints.
8. Consistency: spacing, radius and shadow come from tokens; no one-off values.
9. Accessibility: contrast, focus visible, reduced motion, colour never the only signal.
10. Voice: attributes are distinguishable from competitors' voices.
11. Guideline usability: a stranger could produce on-brand work from the book alone.
12. Craft: optical corrections, consistent strokes, outlined text, clean SVG.
13. Defensibility: no resemblance to known marks; trademark clearance flagged to the human.
14. Rationale: every major choice has a one-line reason and a rejected alternative.

You can't verify these yourself, so list them as next steps for the human: 5-second recognition tests with real people, recall after one exposure, trademark search, and printed proofs.
