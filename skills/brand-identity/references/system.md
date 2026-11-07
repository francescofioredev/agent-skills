# Visual system beyond logo, colour and type

Contents: 1 Spacing · 2 Grid and layout · 3 Shape, radius, elevation · 4 Graphic devices · 5 Icons and illustration · 6 Photography · 7 Data viz · 8 Motion · 9 Applications

## 1. Spacing

- Use a 4px base with 8px steps for layout. A good scale is Carbon's: 2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96, 160. Pick one naming scheme (numeric, or t-shirt sizes such as xs 4 · sm 8 · md 16 · lg 24 · xl 32 · 2xl 48 · 3xl 64 · 4xl 96) and use it everywhere.
- No off-scale values. Proximity encodes relation: padding inside a component is smaller than the gap between components, which is smaller than the gap between sections. Tokens stay the same per screen size; layouts step down a token at breakpoints (e.g. 16 → 8 below 768px).
- Line-heights are multiples of the 4px base (16/24, 18/28).
- Density is a brand choice, so write it down. "Airy" means section gaps of 96-160px on desktop; that suits hospitality, luxury and wellness. "Dense" means 48-64px; that suits editorial sites and tools. Use 48-80px on mobile.

## 2. Grid and layout

- Defaults (convention):
  - 12 columns on desktop, 8 on tablet, 4 on mobile;
  - gutters of 16-32px;
  - margins of 16-24px on mobile and 32-80px on desktop;
  - content max width 1120-1280px;
  - prose at 60-70ch.
- Keep one main alignment axis and a few section layouts reused. Asymmetry is fine as long as the grid stays visible. Müller-Brockmann derived rows and gutters from the baseline grid; let the vertical rhythm follow the body line-height.

## 3. Shape, radius, elevation

- Choose one radius family and derive it from the logo's corner geometry. Rounded type combined with square corners creates dissonance. Typical values are 2-8px for inputs and badges, 12-16px for cards, and full rounding for pills and avatars. The evidence that corner shape affects personality is thin (round reads warmer than angular), so treat this as a coherence rule, not as psychology.
- Choose one elevation strategy, never both:
  - flat surfaces with 1px borders; or
  - 2-3 soft shadow levels, tinted from the palette's dark at 6-16% opacity.
- Borders: one width (1px, 2px for emphasis), coloured from the neutral scale.

## 4. Graphic devices

Pair a fixed core (logo, one colour, one type behaviour) with **one** flexible mechanism. Derive the devices from the mark:
- crop or zoom into the symbol;
- repeat it on a grid as a pattern;
- use its negative space as a frame or mask;
- extract its curve or angle as a divider;
- reuse its stroke and radius for icons.

Mastercard is the model: parametric circles generate patterns, and the letterforms each hold part of a circle. Define at most 3 devices (one pattern, one supergraphic or crop, one frame), each with rules for scale, colour pairs and placement (bleed, corner anchor).

## 5. Icons and illustration

- Icons: one grid (24px, with a 20px live area), one stroke (1.5-2px), one corner and cap treatment taken from the logo, one fill style (outline or solid), consistent detail and metaphors. Test at 16px. Use an existing set that matches (Lucide, Phosphor, Tabler, Material Symbols) before drawing custom icons, and restyle its stroke and corners to match the system.
- Illustration (only if it has a job): line, flat shape or texture; a 3-5 colour subset; a stroke weight; figure proportions or none; where it appears (empty states, section headers) versus where photography appears.

## 6. Photography and art direction

Specify:
- subject: what is shown, and who;
- light: natural or soft, time of day;
- composition and crop;
- colour grade: warmth, contrast and saturation, as a preset;
- props and backgrounds;
- what is never shown.

Add 5 do and 5 don't examples, preferably from the client's own photos. Keep colour temperature consistent across seasons. Stock imagery, if unavoidable, gets the same grade and crop rules.

## 7. Data viz (only if relevant)

Use at most 6-8 categorical colours (sources differ), sequential palettes only for ordered data, and at least 3:1 for marks against the background. Label marks directly when colour contrast is weak. Check the palette against Okabe-Ito as a colour-blind-safe reference, and run a CVD simulation.

## 8. Motion

- One easing family and three durations, tied to personality: calm means slower ease-in-out, energetic means a snappier ease-out.
- References:
  - NN/g: most UI motion runs 100-500ms; ease-out for entering, ease-in for leaving; nothing linear.
  - Carbon: 70ms for micro feedback, 110-150ms for small changes, 240ms for expansions, 400ms for large moves.
- Always honour `prefers-reduced-motion`.
- Logo animation: ≤ 2s, assembled from the mark's own geometry, ending on the static lockup.

## 9. Applications (stress test)

Choose the applications from the business's vertical and production limits, using [verticals.md](verticals.md). Build them with `scripts/mockups.mjs`. The generic list below is only a fallback when no vertical fits. Render at least 5 at real size, choosing the hardest that apply:
- website hero and nav, light and dark;
- social avatar in a circle crop, plus a cover;
- favicon in a browser tab;
- app or home-screen icon (1024 square, no text, no transparency);
- business card;
- signage or door plate;
- a printed document or invoice;
- an email signature;
- a WhatsApp chat header, if the brand lives there.

Every application must be built from tokens and rules alone. If you need a new decision to make one look right, the system has a gap: fix the system, not the mockup.
