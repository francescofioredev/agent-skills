# Applications by vertical (phase 6)

Contents: 1 Method for any vertical · 2 Ten vertical sheets · 3 Building the mockups · 4 Realistic mockups

Where a brand is met, and under which production limits, depends on the business. A wine label and a thermal receipt test an identity in completely different ways. Pick the touchpoints from the business's real journey, always include its two hardest tests, and render them.

## 1. Method for any vertical

1. Map the customer journey: discover → evaluate → buy or book → use or consume → after (share, return, recommend).
2. At each stage, list where the customer actually meets the brand, physical or digital. Ask the client, or read their site, reviews and photos.
3. For each touchpoint, note how it is produced and the limit that imposes:

| Production method | Limits |
|---|---|
| Offset or digital print | Full colour |
| Single-colour stamp, rubber stamp, branding iron | No tints, no fine detail |
| Thermal printer (scale labels, receipts) | Black only, roughly 200 dpi, about 58-80mm wide |
| Embroidery | Strokes ≥ ~1mm, few colours, no small text |
| Engraving or laser | One colour, no gradients |
| Woven label | Tiny, 2-4 colours |
| Screen print | Spot colours |
| Foil or emboss | Shapes only, no fine text |
| Signage | Viewed from far away (letter height roughly 25mm per 10m of reading distance, a heuristic) |
| Screens | From a 16px favicon up to a 1440px hero |

4. Choose 5 or more touchpoints. Include the two hardest: the smallest, the fewest colours, the worst material, the farthest viewing distance.
5. Map them to mockup ids (`node scripts/mockups.mjs --list`). If a touchpoint has no template, build it as HTML/SVG the same way.

## 2. Vertical sheets

Each sheet gives the touchpoints that matter, the hardest tests, the category codes to keep or break (a starting point; the real audit decides), and the mockup ids to run.

### Winery (cantina)
- **Touchpoints:** front and back label, capsule top, shipping case, wine list or price list, tasting sheet, cellar-door signage, e-commerce, trade-fair stand.
- **Hardest tests:** a label of about 9×11cm on dark glass. The capsule top (~30mm) carries only the mark.
- **Production:** labels are often foil, emboss or textured paper. The design must still work flat and in one colour.
- **Legal space:** EU wine labels need room for the denomination, % vol, nominal volume, allergens ("contains sulphites"), lot and bottler. Since December 2023, ingredients and nutrition are required too, usually through a QR e-label, with energy value on the label itself. Check the current rules for the country.
- **Codes:** dominant are crests, scripts, gold and château drawings. Emergent are bold typographic labels, artist labels and hand-drawn natural-wine labels.
- **Mockups:** `wine-bottle web-desktop business-card menu sign social`.

### Butcher / deli (macelleria, gastronomia)
- **Touchpoints:** shop fascia, window vinyl, counter price tags, scale and vacuum-pack labels, wrapping paper and stickers, apron, carrier bag, van, Google Maps and Instagram.
- **Hardest tests:** the thermal-printed scale label (black only, low resolution), and a single-colour stamp on kraft paper.
- **Legal space:** prepacked food needs room for its mandatory information (EU Regulation 1169/2011).
- **Codes:** red and white, cow or pig silhouettes, crossed cleavers, chalkboard script. These are literal-icon traps.
- **Mockups:** `sign wrap-sticker price-tag apron tote social`.

### Tech startup
- **Touchpoints:** product UI (light and dark), app icon, favicon, docs, OG images, pitch deck, social, job posts, email, stickers and merch.
- **Hardest tests:** the app icon at 29px, and a dense data UI in dark mode.
- **Codes:** purple-blue gradients, geometric sans, abstract blobs, and "AI sparkle" icons. Most of the review.md tell list lives here, so breaking at least one dominant code is close to mandatory.
- **Mockups:** `web-desktop web-mobile app-icon favicon pitch-slide social email-signature`.

### Hotel
- **Touchpoints:** booking site, OTA listings (tiny square avatar), facade sign, wayfinding and room numbers, key card, stationery, amenity labels, restaurant and breakfast menus, uniforms, towel embroidery, confirmation emails and WhatsApp.
- **Hardest tests:** towel and robe embroidery, the OTA avatar at around 40px, room numbers read from a corridor.
- **Codes:** crowns, crests and gold scripts; boutique hotels use monograms.
- **Mockups:** `web-desktop web-mobile key-card door-plate sign menu letterhead whatsapp email-signature`.

### B&B / holiday apartments
- **Touchpoints:**
  - Airbnb and Booking listings (photo-first, avatar);
  - a direct booking site;
  - **WhatsApp as the main channel**;
  - a welcome book or house manual;
  - a door plaque and key tag;
  - a breakfast card;
  - a review-request card;
  - a Google Business profile.
- **Hardest tests:** the WhatsApp avatar in a circle crop at about 40px, and a small plaque beside an apartment door.
- **Codes:** seaside clichés (anchors, waves, shells, rope), handwritten scripts, terracotta and olive. A shell or a wave is allowed only when `decisions.md` traces it to a real fact, such as the name, the place or an existing recognised asset.
- **Mockups:** `whatsapp web-mobile key-card door-plate menu social business-card`.

### Farm stay / agriturismo
- **Touchpoints:** product labels (oil, wine, preserves, honey), road signage seen from a moving car, menus, a wedding and event kit (invitations, place cards), a site with booking and shop, uniforms, stamps on wooden crates.
- **Hardest tests:** road-sign legibility at distance, and the brand burned or stamped on wood (one colour, coarse).
- **Codes:** olive branches, wheat ears, cursive scripts, sepia, coats of arms.
- **Mockups:** `jar wine-bottle sign menu web-desktop tote wrap-sticker`.

### Law firm / professional studio
- **Touchpoints:** letterhead, PDF report or opinion template, business card, engraved office plaque, email signature, site with team bios, LinkedIn, presentation template.
- **Hardest tests:** the engraved plaque (no colour, fine detail lost), and the letterhead after a black-and-white photocopy.
- **Codes:** navy, serif capitals, scales of justice, columns. The partners' names as a wordmark are common and fine.
- **Legal:** professional ethics codes can restrict advertising claims, so check the local rules before writing taglines.
- **Mockups:** `letterhead business-card door-plate email-signature web-desktop pitch-slide`.

### Restaurant / bar
- **Touchpoints:** printed menu (it changes often, so it must be easy to update), table tent, sign, site with booking, Instagram (food photography leads), aprons, takeaway bags, boxes and stickers, thermal receipts, coasters, napkins.
- **Hardest tests:** the logo on a thermal receipt, a stamp on a takeaway box, menu legibility in dim light.
- **Codes:** these vary by cuisine (tricolore, chalkboard, neon script).
- **Mockups:** `menu sign apron wrap-sticker social web-mobile`.

### Retail / fashion
- **Touchpoints:** storefront, shopping bag, tissue paper and sticker, hangtag, woven garment label, price tags, packaging box, e-commerce, receipts, social.
- **Hardest tests:** the woven label (tiny, 2-4 colours), the hangtag.
- **Mockups:** `sign tote price-tag wrap-sticker web-desktop social`.

### Wellness / spa / studio
- **Touchpoints:** booking site or app, class schedule, signage, towel and robe embroidery, product labels (cosmetics need room for the INCI list), gift and membership cards, social.
- **Hardest tests:** embroidery, and small product labels carrying long legal text.
- **Codes:** pastels, lotus flowers, leaves, thin script. All are on the generic-look list.
- **Mockups:** `web-mobile app-icon jar key-card tote social`.

## 3. Building the mockups

1. Write a brand file following `assets/brand.example.json`:
   - name;
   - logo SVG paths (`lockup`, `mark`, `stacked`, `wordmark`); narrow slots (wine bottle, jar, price tag, key card, the 180 px favicon tile) fit `stacked` to a box when it is given, and the 16/32 px favicons stay the mark;
   - colours (`paper`, `surface`, `ink`, `muted`, `brand`, `onBrand`, `dark`, `onDark`);
   - fonts (`display`, `text`, an optional Google Fonts URL);
   - radius;
   - real copy for the vertical: product names, prices, menu items, people, contacts.
2. Run `node scripts/mockups.mjs brand.json <out-dir> --only <ids> --png`. It writes `mockups.html` and, with headless Chrome, `mockups.png`.
3. Open the PNG and judge every tile against the system: list the defects (logo too small, text clipped, contrast low), fix them, rerun, then show. Use real copy, never placeholder text, because names and prices change how a label or a menu reads.
4. A touchpoint missing from the templates (a van, a branding iron, a woven label) gets a custom HTML/SVG tile in the same style. Its limit from the table in section 1 must be visible in the tile (one colour, coarse, small).

Flat mockups are the **verification** layer. They use the real tokens, fonts and SVGs, so what passes here is what will be produced.

## 4. Realistic mockups

When a client says "mockup" they usually mean a photo: the bottle on their table, the sign on their facade. Flat SVG mockups did not satisfy that request. Realistic mockups are built in two steps so the artwork stays exact.

1. **Scene from real photos.** Generate the scene with the client's real property photos as references, never an invented place: `scripts/scene.sh <out.png> "<scene>" --photo photos/facade.jpg --look-file brand/look.txt --ratio 3:2`. Ask for the surface blank (a plain label, an empty sign board) so the model has nothing to invent.
2. **Composite the real artwork.** Image models blur and misspell labels, so never let them draw the logo or text. Export the flat artwork as PNG and place it on the blank surface: `scripts/composite.sh scene.png label.png out.png --quad x1,y1,x2,y2,x3,y3,x4,y4` (the four corners of the blank surface in scene pixels, in the order top-left, top-right, bottom-right, bottom-left; add `--cylinder 0.5`-`0.7` for bottle and jar labels, and lower `--light` from its 0.8 default if the scene's shading muddies the art).

Rules:
- **One shared LOOK.** Write the light, lens, colour grade, film feel and time of day once in `brand/look.txt` and pass it to every scene with `--look-file`. Scenes made with different looks read as different brands.
- **Write the scene like a photographer's brief:** subject and surface; setting from the sacred facts; camera height and lens feel; mood words from the attributes; what must not appear.
- **Ask first.** Each scene uses the user's image quota. Make 1-3 scenes only after the flat mockups pass, and only when the user agrees.
- **Inspect every result** at real size: the surface geometry, the light on the artwork, the edges of the composite. Discard any scene that changed the place itself (a wrong window, an extra floor). Label survivors "illustrative scene".
- **Tool fallbacks.** `scene.sh` uses the Codex CLI with the user's ChatGPT login (`codex login` if expired). When Codex is not available, use any image-generation tool the session has, with the same photos, LOOK and blank-surface brief, and still composite the artwork yourself. With no image tool at all, hand the user the prompt, the LOOK and the reference photos so they can generate the scene, then composite what they bring back.
