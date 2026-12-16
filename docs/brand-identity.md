# brand-identity

An agent skill that creates, refreshes or extends a brand identity the way identity designers work. The usual AI failure is jumping straight to a palette and a font, which lands on the category average. This skill runs strategy first, concept second, system third and proof last, and backs the visual choices with scripts instead of eyeballing.

It is for anyone who uses a coding agent (Claude Code, the Claude app, Cowork) to build a brand: a freelancer or small studio working for a client, or an owner doing their own. It works as a full seven-phase run, and as a toolkit: each task (type, palette, spacing, logo balance, mockups, asset kit, tokens) runs alone on an existing brand.

Plain prompting, or a UI skill such as `frontend-design`, goes from "make me a brand" to a palette and a font in one step. This skill makes you write a brief with sacred facts, audit real competitors and choose between three territories first; the visual system then has to trace back to one of those. It also measures: contrast comes from `palette.mjs check`, small-size legibility from `logo-sheet.sh`, and the review has pass/fail gates. Use a UI skill when you only need a page styled; use this one when the identity itself has to be defended.

It triggers on requests to create or redo a brand, logo, visual identity, guidelines, colour palette, brand typography or design tokens, also in Italian ("identità visiva", "palette colori", "logo nuovo"). Example prompts:

- "Create a brand identity for a small winery."
- "We have a logo and one colour. Build the rest of the system around it."
- "Refresh this B&B's brand, keep what guests already recognise."

### In practice

- **Holiday-apartment business, Refresh.** Audit of 12 category and 5 adjacent brands, three territories. Review gates G1-G3 passed at 22/28. G1 caught two failing contrast pairs (olive text at 3.97:1, accent colours on stone at 4.06-4.35:1) and turned them into usage rules. G2 found the 16 px favicon weak. The tokens build produced 116 DTCG tokens with 0 broken aliases.
- **Three projects, one retrospective** (a holiday-apartment business, a drinks start-up, a farm stay):
  - Every mark the AI invented was rejected. Every mark traced from the owner's or designer's own drawing passed first time; in one project that came after about 30 AI variants. The skill now traces first and only draws when nothing exists.
  - Type was the biggest time sink: about 8 rounds on one logotype, 4 family swaps on another, none on the third. Weights are now built by interpolating the official masters, and a glyph board shows what is missing before the owner sees it.
  - A first round shown without a mood check scored 0 of 10. A 3-pole mood check now comes before the territories.
  - Flat SVG mockups were not what owners meant by "mockup". Photoreal scenes now put the real flat artwork on top.
  - Facts read off photos survived handoffs unchecked. The brief now marks each fact as seen or verified.

## When not to use it

- **You only need a palette or a page.** Seven phases is heavy for that. Run a single task instead (see [Scripts](#scripts)).
- **The owner has fixed parts of the brand.** In a Refresh the skill still pushes changes. In one session it proposed a new logo after the user had said the logo stays. State what is frozen in your first message; Refresh treats it as a sacred fact, but check the territories against it.
- **It was installed mid-session.** The agent may not load it. Start a new session, or ask it to read `SKILL.md` first.
- **You need legal or human proof.** Trademark clearance, recognition tests with real people, print proofs and font licences stay with you. The skill lists them as next steps and does not claim them.

## Requirements

Only Node is needed for the core scripts. Everything else unlocks one feature, and every script checks its own dependencies: when one is missing it exits 2 with one line saying what to install, or the manual fallback.

| Tool | Used for | How the scripts find it | Without it |
|---|---|---|---|
| Node 18+ | every `.mjs` script | `node` on `PATH` | nothing runs; the method in `SKILL.md` still guides the work by hand |
| Chrome or Chromium | `--png` output, `kit-export` PNGs | `$CHROME`, then the standard macOS and Linux paths, then `google-chrome`, `google-chrome-stable`, `chromium`, `chromium-browser` on `PATH` | scripts write HTML or SVG for you to open and screenshot; `kit-export` falls back to ImageMagick |
| ImageMagick 7 | `logo-sheet.sh`, `composite.sh`, `kit-export` fallback | `magick` on `PATH` | no logo proof sheet, no compositing |
| Python 3 + fontTools | `font-weight.py` (build a weight, glyph board) | `python3` on `PATH`, `import fontTools` | pick from existing weights only |
| Codex CLI (optional) | `scene.sh` photoreal scenes | `codex` on `PATH`, logged in | `scene.sh` prints the prompt and image list to paste into ChatGPT, and exits 2 |

Install on macOS (Homebrew):

```bash
brew install node imagemagick python
brew install --cask google-chrome      # skip if Chrome is already installed
```

Install on Debian or Ubuntu:

```bash
sudo apt install nodejs chromium python3-fonttools python3-brotli
node --version    # must be 18 or newer; if not, install Node from nodejs.org or with nvm
```

On Fedora, `sudo dnf install nodejs chromium ImageMagick python3-fonttools`. On Arch, `sudo pacman -S nodejs chromium imagemagick python-fonttools`.

ImageMagick on Linux: the scripts need version 7, which provides `magick`. Fedora and Arch ship 7. Debian and Ubuntu LTS ship 6, which has only `convert` and will not work. Download the `x86_64.AppImage` from the [ImageMagick releases](https://github.com/ImageMagick/ImageMagick/releases), then:

```bash
chmod +x ImageMagick-*-x86_64.AppImage
sudo mv ImageMagick-*-x86_64.AppImage /usr/local/bin/magick
magick -version   # should print "Version: ImageMagick 7..."
```

fontTools with pip: Homebrew and recent Linux Python refuse `pip install` into the system Python (`externally-managed-environment`). Use a virtual environment and start your agent from a shell where it is active, so the scripts' `python3` sees it:

```bash
python3 -m venv ~/.venvs/brand
~/.venvs/brand/bin/pip install fonttools brotli   # add ufo2ft ufoLib2 for UFO masters
source ~/.venvs/brand/bin/activate                # then start claude in this shell
```

Codex CLI, only for photoreal scenes:

```bash
npm install -g @openai/codex
codex login        # opens a browser; use --device-auth on a machine without one
codex login status
```

Check everything at once. This is the same check the skill runs first; it prints `ok` or `MISSING` per tool:

```bash
bash -c 'for t in node python3 magick; do command -v $t >/dev/null && echo "ok $t" || echo "MISSING $t"; done; python3 -c "import fontTools" 2>/dev/null && echo "ok fonttools" || echo "MISSING fonttools"; { [ -x "${CHROME:-}" ] || command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser || ls "/Applications/Google Chrome.app" || ls "/Applications/Chromium.app"; } >/dev/null 2>&1 && echo "ok chrome" || echo "MISSING chrome"; command -v codex >/dev/null && echo "ok codex (optional)" || echo "no codex (optional)"'
```

## Install

### Claude Code, with the skills CLI

From the root of your project, for this project only:

```bash
npx skills add francescofioredev/agent-skills --skill brand-identity
```

The skill lands in `.claude/skills/brand-identity/`. The CLI also writes a `skills-lock.json` that records the source, and may write a copy under `.agents/skills/`. Commit them if your team should get the skill too. The CLI ends with "Review skills before use; they run with full agent permissions": the skill runs local scripts, so read `SKILL.md` and `scripts/` if that matters to you.

For every project on your machine, add `-g`; the skill then lands in `~/.claude/skills/brand-identity/`:

```bash
npx skills add francescofioredev/agent-skills --skill brand-identity -g
```

The CLI asks which agents to install for. To skip the questions, add `-a claude-code -y`. Check it worked with `npx skills ls` (add `-g` for a global install): it lists `brand-identity` under "Project Skills" (or "Global Skills").

Start a new Claude Code session after installing. A skill added mid-session may not load.

### Claude Code, as a plugin

Inside Claude Code:

```
/plugin marketplace add francescofioredev/agent-skills
/plugin install brand-studio@francesco-skills
```

The same works from a shell with `claude plugin marketplace add francescofioredev/agent-skills` and `claude plugin install brand-studio@francesco-skills`. The skill then shows up as `brand-studio:brand-identity`. Restart the session.

### Claude app and Cowork

1. **Add the marketplace.** In the app: Customize, Plugins, Add, Add marketplace, paste `francescofioredev/agent-skills`. Install `brand-studio`.
2. **If the marketplace cannot be added, or the skill does not load,** upload a package instead. There is a [reported bug](https://github.com/anthropics/claude-code/issues/39400) where marketplace plugins show up in Cowork without their skill files, while the same plugin uploaded as a file works. Build it from a clone of the repo:

   ```bash
   git clone https://github.com/francescofioredev/agent-skills.git
   bash agent-skills/scripts/build-plugin.sh ~/Downloads/brand-studio
   ```

   It needs `node` and `zip`, and writes `brand-studio.plugin` and `brand-identity.zip`. Upload `brand-studio.plugin` in Customize, Plugins, Add, Upload plugin. Use `brand-identity.zip` instead for a plain skill upload (Settings, Skills). If an upload rejects the skill description as too long, rebuild with `--short-description` as the second argument; it shortens the description in the package only.
3. **Enable code execution and file creation, and allow network access** in the settings, or the scripts and font downloads cannot run.
4. **Connect the project folder,** so outputs land next to the brand files.
5. **Smoke test.** Cowork's code environment is isolated and its runtimes vary, so paste this before real work:

   > Check the runtimes for the brand-identity skill. Run `node --version`, `python3 --version`, `python3 -c "import fontTools"`, `magick -version`, and look for Chrome or Chromium. Report which exist, and for each missing one say what the skill will skip.

## Configuration

There is no config file. Three environment variables change behaviour:

| Variable | Default | Effect |
|---|---|---|
| `CHROME` | auto-detected (see [Requirements](#requirements)) | full path to a Chrome or Chromium binary, for installs outside the standard paths, e.g. `CHROME=/opt/chrome/chrome` |
| `RASTERIZER` | Chrome, else ImageMagick | `magick` makes `kit-export.mjs` rasterize with ImageMagick; `none` writes SVG only |
| `CODEX_HOME` | `~/.codex` | Codex's own home; `scene.sh` copies the generated image from `$CODEX_HOME/generated_images` |

Set them in the shell you start the agent from, e.g. `export CHROME=/opt/chrome/chrome`.

Each brand's settings live in its `brand.json`: colours, fonts, logo files, sample copy. The format is in `assets/brand.example.json` inside the skill folder (`.claude/skills/brand-identity/assets/` for a project install).

## Worked example

This runs the local toolkit end to end on the bundled example brand. It needs Node, and Chrome for the PNGs and ImageMagick 7 for the proof sheet; no account or paid service. It assumes the project install. Run every step from your project root, in the same shell, after setting:

```bash
S=.claude/skills/brand-identity
```

For a `-g` install use `S=~/.claude/skills/brand-identity`. For the plugin, find the folder with `find ~/.claude/plugins -type d -name brand-identity`.

1. **Start a brand file** from the example:

   ```bash
   mkdir -p brand
   cp $S/assets/brand.example.json brand/brand.json
   ```

   The example's logo paths point at files that do not exist yet; the mockups then use a text wordmark.

2. **Build a colour scale** around the brand colour:

   ```bash
   node $S/scripts/palette.mjs scale --anchor '#146173'
   ```

   It prints a 12-step light and dark scale.

3. **Check contrast** of text on background. Arguments are pairs, foreground then background:

   ```bash
   node $S/scripts/palette.mjs check '#2a2620' '#f7f2ea' '#146173' '#f7f2ea'
   ```

   ```
   fg       bg       WCAG    AA-text AA-large/UI AAA   APCA Lc
   #2a2620  #f7f2ea  13.49:1 pass    pass        pass    94.5
   #146173  #f7f2ea   6.31:1 pass    pass        FAIL    76.6
   ```

   WCAG is the contrast ratio the accessibility rules use and the one the check enforces. APCA Lc is a newer perceptual score, shown for information only (`references/color.md`). A pair that fails AA text makes it exit 1, e.g. `'#78b6c7' '#f7f2ea'` at 2.02:1.

4. **Build the design tokens:**

   ```bash
   node $S/scripts/tokens-build.mjs brand/brand.json brand/tokens
   ```

   It prints four contrast checks, all `pass`, and writes `brand/tokens/brand.tokens.json` (DTCG, the W3C design tokens format) and `brand/tokens/tokens.css`.

5. **Render mockups** from the same file:

   ```bash
   node $S/scripts/mockups.mjs brand/brand.json brand/mockups --list
   node $S/scripts/mockups.mjs brand/brand.json brand/mockups --only business-card,favicon,web-mobile --png
   ```

   `--list` names the 20 mockups. The second command writes `brand/mockups/mockups.html` and, with Chrome, `mockups.png`. Without Chrome you get the HTML only. The example lists logo files that a fresh copy does not have, so the mockups set the name in the display font and show its initial where a mark goes.

6. **Proof a mark at small sizes** (needs ImageMagick 7). Any SVG works; this one is a placeholder:

   ```bash
   cat > brand/mark.svg <<'EOF'
   <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#146173"/><rect x="38" y="20" width="24" height="60" fill="#f7f2ea"/></svg>
   EOF
   bash $S/scripts/logo-sheet.sh brand/logo-sheet.png brand/mark.svg
   ```

   `brand/logo-sheet.png` shows the mark at 128, 64, 32 and 16 px plus a 6x zoom of the 16 px, on dark at 128 and 32 px, in one colour black and white, and blurred.

The same steps through the agent: start a new session and type

> Use the brand-identity skill. Brand file: brand/brand.json. Check the contrast of every text pair, build the tokens into brand/tokens, and render the business-card, favicon and web-mobile mockups as PNG into brand/mockups.

### A full run

For a new brand, type something like "Create a brand identity for a small winery. Here are photos of the cellar and the current label." The agent then:

1. Reads what you gave it, asks at most 8 questions, runs a 3-pole mood check and writes `brief.md`. You confirm the brief.
2. Audits 8-12 competitors and 3-5 adjacent brands.
3. Maps attributes to decisions and proposes ownable assets.
4. Shows three territories, each with a hero application at real size. You pick one; it goes into `decisions.md`.
5. Builds the system: logo family, colour, type, spacing and the rest, proofed with `logo-sheet.sh` and the contrast check.
6. Renders the touchpoints for your sector as mockups; photoreal scenes only if you agree to spend the image quota.
7. Reviews against a list of AI-generic tells and a 14-criteria rubric, then writes the guidelines, the asset kit and the tokens.

Expect several sessions and many rounds of feedback; the review gates must pass before it calls the work done.

## Costs and external services

- **Your agent.** Every task runs on your own Claude plan or API usage. A full run is long; single tasks are short.
- **Codex CLI and image generation (`scene.sh`, optional).** It needs a ChatGPT account. `scene.sh` is written for a ChatGPT login, not an API key. Per [OpenAI's Codex pricing](https://developers.openai.com/codex/pricing), Codex is included in paid ChatGPT plans, image generation counts against the same usage limits and uses them up 3-5 times faster, it is not available on the Free plan, and past the included limits it draws on credits. `/status` inside the Codex CLI shows what is left. The skill asks before each scene. Without Codex, `scene.sh` prints the prompt to paste into ChatGPT yourself, and everything else still works.
- **Google Fonts.** `type-specimen.mjs` downloads font metadata from `raw.githubusercontent.com/google/fonts` and the fonts from `fonts.googleapis.com`. Mockups load the `googleFonts` URL from `brand.json` when rendered. Both are free; offline, the specimens fall back to local files passed with `--files`.
- Nothing else is called. No data leaves your machine except those requests and what your agent sends to its own provider.

## Troubleshooting

| Symptom | Fix |
|---|---|
| The agent ignores the skill | Start a new session after installing. Or ask it to read `SKILL.md` in the skill folder first. |
| `npx skills add` stops to ask questions | Add `-a claude-code -y`. |
| `MISSING chrome`, or `--png` says Chrome was not found, though it is installed | Set `CHROME` to the binary, e.g. `CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"` or `CHROME=$(command -v chromium)`. |
| `ImageMagick 7 (magick) not found` on Linux | Your distro ships ImageMagick 6. Install 7 from the AppImage, see [Requirements](#requirements). |
| `pip install` fails with `externally-managed-environment` | Use the virtual environment in [Requirements](#requirements), or `apt install python3-fonttools`. |
| `tokens-build.mjs` exits 1 | A text pair is below 4.5:1; the failing line says which. Fix the colour, or pass `--no-fail` for a draft. |
| `palette.mjs check` exits 1 | Same: a pair fails AA text. Read the `AA-text` column, or add `--no-fail`. |
| `scene.sh`: `Codex CLI not found` | Expected without Codex. Paste the printed prompt into ChatGPT with the images in the order listed. |
| `scene.sh`: `Codex session expired` | Run `codex login`, then retry. |
| Cowork shows the plugin but not the skill | The marketplace bug above. Upload the `build-plugin.sh` package instead. |

## Update and uninstall

Skills CLI install, from the project root (add `-g` for a global install):

```bash
npx skills update brand-identity
npx skills remove brand-identity -y
```

`update` pulls the latest version from GitHub; it may also print "Failed to check for deleted skills", which is harmless. `remove` deletes the skill folder but leaves its entry in `skills-lock.json` and an empty `.claude/skills/`; delete those yourself if nothing else uses them. It also says it is targeting dozens of agents: it checks every agent folder it knows and removes only what exists.

Plugin install:

```bash
claude plugin marketplace update francesco-skills
claude plugin update brand-studio@francesco-skills
claude plugin uninstall brand-studio@francesco-skills
```

Or `/plugin` inside Claude Code. In the Claude app, remove the plugin under Customize, Plugins; to update an uploaded package, upload a new build with the same plugin name.

## Reference

### Modes

| Mode | When | Phases |
|---|---|---|
| New | No brand exists | 1-7 |
| Refresh | A brand exists; keep its recognised equity | 1-7, with the equity as fixed facts |
| Extend | A logo or colours exist; derive the rest | 1 (short), 5, 6, 7 |

### The seven phases

| Phase | What happens | Gate |
|---|---|---|
| 1 Strategy | Reads existing material, asks at most 8 questions, writes `brief.md`: onliness statement, attributes with limits, sacred facts (real place, material, name, heritage), each tied to its photo path and marked seen or verified. A 3-pole mood check runs before the brief is committed | User confirms the brief |
| 2 Audit | 8-12 competitors and 3-5 adjacent brands, captured for real, classified into dominant / residual / emergent codes; Keep / Break / Borrow | none |
| 3 Bridge | Attribute to decision map; 3-5 candidate ownable assets, each with a swap test | none |
| 4 Territories | Three concept-led directions, each with a hero application at real size; one recommended | User picks; recorded in `decisions.md` |
| 5 System | Logo family, colour, type, spacing, shape, elevation, devices, icons, imagery, motion | Logo sheet and contrast matrix pass |
| 6 Applications | Touchpoints chosen by sector and production limits (thermal print, stamp, embroidery, signage distance), including the two hardest; flat mockups; optional photoreal scenes | No new decisions needed |
| 7 Review | Critique against a list of AI-generic tells, rubric of 14 criteria, then guidelines, asset kit and DTCG tokens | Gates G1-G3 pass, score of at least 20/28 |

Every major choice goes into `decisions.md` with the alternative it rejected and why.

### Scripts

All scripts live in `scripts/` inside the skill folder. Run any of them alone.

| I want to... | Command | Needs |
|---|---|---|
| Compare candidate fonts side by side | `node type-specimen.mjs <out-dir> --text "<brand name>" --fonts "A,B" [--files a.ttf] [--sizes 16,24,48,96,160] [--png]` | Node; network for Google Fonts; Chrome for `--png` |
| Build a heavier or lighter weight | `python3 font-weight.py instance <regular> [<heavy>] [--t <0..1>] [--axis wght=650] --out <file> [--family "<Name>"]` (two masters, or one variable font) | Python 3, fontTools |
| Check a built font against its parent | `python3 font-weight.py coverage <new> <parent> <out-dir> [--png]` | Python 3, fontTools; Chrome for `--png` |
| Draw or fix a glyph, a ligature, a wordmark letter | A font editor that keeps OpenType layout (Fontra); see `type-build.md` section 6 | Browser or Fontra Pak |
| Build a colour scale | `node palette.mjs scale <hue> <chroma>` or `scale --anchor <#hex>` | Node |
| Check contrast | `node palette.mjs check <fg> <bg> [<fg> <bg> ...] [--no-fail]` | Node |
| See how a colour sits against framework defaults | `node palette.mjs info <#hex>` | Node |
| Proof the logo at 128/64/32/16 px | `bash logo-sheet.sh <out.png> <mark.svg> [more.svg ...]` | ImageMagick 7 |
| Balance a lockup | `node lockup-balance.mjs <lockup.json> <out-dir> --lever gap\|ratio\|align\|icon-gap\|mark-size [--values a,b,c] [--png]` | Node; Chrome for `--png` |
| Render flat mockups | `node mockups.mjs <brand.json> <out-dir> [--only id,id] [--png] [--list]` | Node; Chrome for `--png` |
| Generate a photoreal scene | `bash scene.sh <out.png> "<scene>" [--photo p.jpg]... [--look "<text>" \| --look-file f] [--ratio 3:2] [ref.png ...]` | Codex CLI, else prints the prompt |
| Put real flat artwork on a generated product | `bash composite.sh <scene.png> <artwork.png> <out.png> --quad x1,y1,x2,y2,x3,y3,x4,y4 [--cylinder 0..0.95] [--feather px] [--light 0..1]` (corners TL,TR,BR,BL) | ImageMagick 7 |
| Export the asset kit (logo forms by ink, favicons, maskable, social) | `node kit-export.mjs <kit.json> <out-dir>` (format in `assets/kit.example.json`) | Node; Chrome, else ImageMagick |
| Build the design tokens | `node tokens-build.mjs <brand.json> <out-dir> [--no-fail]` | Node |

`brand.json` takes `logo.lockup`, `mark` and optional `stacked` and `wordmark`; narrow mockups use the stacked lockup.

### Sector playbook

`references/verticals.md` holds a method for any business (journey, touchpoints, production limits, the two hardest tests) and ten sector sheets: winery, butcher/deli, tech startup, hotel, B&B, farm stay/agriturismo, law firm, restaurant, retail, wellness. Each lists the touchpoints that matter, the hardest tests, legal space to reserve (EU wine e-label, food information, INCI), category codes to keep or break, and the mockups to run.

### Sources

`references/sources.md` lists the books, standards and docs behind the rules (Wheeler, Neumeier, Romaniuk, WCAG 2.2, APCA, Radix, Carbon, Utopia, DTCG and others).
