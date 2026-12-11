# Visual Overhaul & Redesign — Research and Plan

Status: proposal · 2026-12-11

This document decides the next course of action after v0.1.0 and defines a complete visual overhaul across the app, player, site, brand assets, share cards and docs.

---

## 1. Decision

**Make a design-led 0.2 before starting the next functional phase.**

The recommendation is a full **“Studio Annual”** redesign: a printed-yearbook/zine system for art, not a dashboard with a playful skin. The first applied output after the design foundation should be **share cards and a year poster**, because those turn the redesign into distribution.

Run a **one-day performance benchmark** in parallel (large-library scan timing and memory), but do not start SQLite, full settings or macOS until the visual system is in place.

### Why this order

- v0.1 proves the core loop; the next biggest gap is **identity and first impression**, not another setting.
- The current UI is an accumulation of quick iterations: cream/coral Fredoka, a dark-gallery legacy, editorial site patches, and three themes that do not share a grammar.
- Share cards are the growth loop. Designing them before the visual system would mean designing twice.
- A token/component system makes every later feature (settings, themes, gallery, export) cheaper.
- The app is fully usable today; desktop performance can be benchmarked now and fixed in v0.2/v0.3 without blocking the redesign.

---

## 2. Next-course options and selling points

| Option | Selling points | Cost / risk |
|---|---|---|
| **A. Visual overhaul + share cards** (recommended) | Coherent identity across app/site/player; stronger beta first impression; makes the product feel “designed” rather than prototyped; share cards create distribution; design system speeds up future features; differentiates from generic Wrapped clones | ~3–4 weeks; subjective review loops; no new functional capability during the work |
| **B. Real-library hardening (SQLite, incremental scan, worker)** | Reliability for 2k+ libraries; faster rescans; visible performance on real folders; clears the biggest technical risk | ~1 week; invisible to demo visitors; beta libraries may be small; optimizing before feedback can target the wrong bottleneck |
| **C. Share cards / year poster only** | Fastest growth feature; cheap to ship; tests a sharing loop; reuses current player data | ~2–4 days; would be redesigned again after A; inconsistent brand; lower perceived quality |
| **D. Full settings + recipes + theme editor** | Delivers the “as customisable as possible” promise; community recipes; less JSON editing | ~1–2 weeks; a settings UI designed on an unfinished visual system will need rework |
| **E. macOS packaging** | Reaches a large artist audience; Electron makes it a port/QA job rather than a rewrite | ~3–5 days plus signing/notarisation/QA; adds a platform support surface before beta feedback |
| **F. More analysis features (style/colour evolution, archetypes)** | Emotional “Wrapped” moments; uses existing metadata | Medium–large; depends on date trust and palette extraction; risks building insights on shaky data |

**Decision: A, with a C-sized share-card deliverable inside it.** B is the next functional track after the redesign. E follows the Windows beta, not the other way around.

---

## 3. Research findings

### What 2025 Wrapped did

Spotify’s 2025 Wrapped is explicitly a **“visual mixtape”**: zine and mixtape culture, 1980s/90s club flyers, cut-out imagery, hand-drawn marks, reduced colour with selective pops, texture, collage and motion. Their creative team describes it as layered, spontaneous and human rather than polished and algorithmic. The campaign also invested in a custom typeface and a motion system.

Sources:
- [Spotify newsroom — 2025 Wrapped campaign](https://newsroom.spotify.com/2025-12-03/wrapped-marketing-campaign/)
- [Designing 2025 Wrapped — Spotify Selects](https://spotifyselects.substack.com/p/designing-2025-wrapped-turning-a)
- [Envato — Wrapped 2025 aesthetic breakdown](https://elements.envato.com/learn/spotify-wrapped-design-aesthetic)
- [Adweek — Wrapped returns with a more human touch](https://www.adweek.com/creativity/after-an-ai-backlash-spotify-wrapped-returns-with-a-more-human-touch-for-2025/)
- [Vucko — Wrapped 2025 motion identity](https://vucko.co/work/spotify-wrapped-2025)

**Takeaway:** the winning energy is “made by a person”, not gradient-heavy tech polish. It is not a template to copy; it validates a tactile, editorial, shareable direction.

### What artist/portfolio design is doing

2026 portfolio and editorial design is moving toward:

- **Tactile texture** — paper, grain, halftone, linen; a reaction to smooth AI output.
- **Controlled chaos / zine layouts** — overlapping layers, asymmetry, taped/pinned elements, editorial spreads.
- **Personality over polish** — the site should feel authored, not templated.
- **Usability boundaries** — imperfection belongs in the expressive layer; navigation, body text and controls stay clean.

Sources:
- [Envato — portfolio design trends 2026](https://elements.envato.com/learn/portfolio-trends)
- [Codrops — websites that feel human](https://tympanus.net/codrops/2026/08/05/a-canvas-for-individuality-creating-websites-that-feel-unmistakably-human-with-readymag/)
- [Readymag — when a portfolio becomes a world](https://blog.readymag.com/when-a-portfolio-becomes-a-world/)
- [Aliora — why 2026 design embraces human imperfection](https://aliora.digital/perspectives/above-the-perfect-aesthetic-why-2026-web-design-is-embracing-human-imperfection)

### Zine, riso and “spot ink” patterns

The strongest concrete visual language for ArtWrapped is the **printed annual**:

- Two or three inks on paper, not unlimited gradients.
- Overprint/multiply for secondary colours.
- Halftone and grain on expressive surfaces, never on body text.
- Flat depth from rules and composition, not glass, blur or glow.
- Short, springy “press” motion rather than long floating fades.
- Slight misregistration for display type and images; paragraphs stay sharp.

Sources:
- [UI Lingo — anti-polish/raw aesthetic](https://uilingo.dev/styles/anti-polish-raw-aesthetic/)
- [Laarpi — riso zine style](https://laarpi.com/styles/riso-zine)
- [ayeeye — spot ink interfaces](https://ayeeye.net/posts/claude-opus/spot-ink)

### Accessibility constraints

The expressive layer is allowed to be imperfect; the functional layer is not. The redesign must respect:

- WCAG AA contrast for text and controls.
- No body copy on grain, halftone, or misregistered layers.
- Reduced motion for Ken Burns, page flips and scene transitions.
- Clear focus states, large touch targets and semantic headings.
- Never use colour alone to convey date confidence; pair with labels/icons.

Reference: [W3C WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/)

---

## 4. Audit of the current visuals

**Strengths to keep**

- Art is already the hero in the player.
- The cream/coral Playdate palette is warm, memorable and distinct from Spotify green.
- The date trail/source badges are honest and unusual.
- The site has a real point of view; it is not a generic SaaS page.
- The player pacing and scene structure are good.

**Problems to solve**

- **Three visual languages:** dark gallery legacy, cream playdate, and editorial site patches do not share type, spacing, borders or motion.
- **Typography is doing too much work:** Fredoka plus Fraunces plus Inter, different display voices across app, site and themes.
- **Dashboard DNA:** the app summary, controls and grids still feel like an analytics tool; metadata is boxed into generic badges.
- **The site is a light conversion of a dark design:** several surfaces read as recoloured rather than composed (washed-out demo stage, competing card/shadow treatments).
- **Themes are not a family:** Gallery Dark, Paper and Playdate are three separate aesthetics, not three skins of one system.
- **Brand assets are placeholders:** the AW monogram, favicon and installer icon are not a memorable identity.
- **No sharing artifact:** the player is screenshot-worthy but there is no designed card, cover or poster; the growth loop is missing.
- **Texture/illustration is absent or generic:** the new direction needs real paper/halftone/doodle assets, not CSS noise sprinkled on cards.
- **Accessibility debt:** muted text on cream can fall below comfortable contrast; focus states and reduced-motion need a full pass.

Screens in question: `docs/screenshots/library.png`, `site-hero.png`, `site-demo.png`, `player-*.png`, `date-review.png`.

---

## 5. Design direction: “Studio Annual”

**A yearly art annual made by the artist, for the artist.** Part studio zine, part gallery catalogue, part mixtape insert. Warm paper, three inks, cut-paper composition, hand annotations, and a clean functional layer.

This is not “scrapbook UI” and not “corporate Wrapped”. The scrapbook is the **cover, chapter openers, stats spreads and share cards**; the library and date review are a clean **light table** for working with files.

### Three directions considered

| Direction | Feeling | Why / why not |
|---|---|---|
| **Studio Annual** (recommended) | Tactile, authored, warm, witty; gallery-catalogue structure with zine energy | Fits drawers, print culture and the yearly format; extends the Playdate palette; high differentiation |
| Gallery Modern | Quiet, museum-like, serif-led, monochrome | Sophisticated, but colder and less “fun”; closer to the current dark theme and harder to share |
| Toybox | Saturated, rounded, sticker-heavy, game-like | Memorable and playful, but risks feeling childish and can overwhelm the artwork |

### Core principles

1. **The art is the image; the UI is the page.** Chrome recedes; art is uncropped and dominant.
2. **A printed annual, not a dashboard.** Cover, contents, plates, spreads, colophon.
3. **Three inks, not infinite gradients.** Limit palette per surface; overprint for depth.
4. **Imperfection in the expressive layer, precision in the functional layer.**
5. **One system, many skins.** Themes change ink/paper/type, not the grammar.
6. **Metadata as margin notes.** Dates, sources and confidence read like annotations, not database fields.
7. **Shareable by construction.** Every key scene has an exportable card composition.
8. **Accessible by default.** Contrast, readability and reduced motion are part of the system.

---

## 6. Visual system

### Colour

- Paper: warm cream `#F6EEDF` (primary), cool paper `#F1EEE6` (alternate).
- Ink: `#211D18` (reading text), soft ink `#4B433A`.
- Inks: coral `#EF5B45`, teal `#2A9D8F`, marigold `#F3B63F`, lilac `#BBA7DB`.
- Semantic: success teal, warning marigold, danger rust, info blue.
- Per-scene surfaces use **two inks + paper**; overprint areas multiply. Body text is always solid ink.
- Contrast is checked before a colour enters the system; coral is for large display/buttons, not 12px body text.

### Typography

Proposed trio (all open-source/OFL, available via Fontsource):

- **Display:** Bricolage Grotesque Variable — editorial, slightly awkward, good at huge sizes.
- **Body/UI:** Instrument Sans — quiet, legible, good at 12–16px.
- **Metadata:** DM Mono — dates, confidence, file formats, source labels.

Fredoka can remain a theme-specific display option if users love it, but it should not be the core brand voice. Fraunces can remain inside the Gallery/Paper skins or be retired; the overhaul should not mix three display faces in one surface.

Type scale: 12 / 14 / 16 / 20 / 28 / 40 / 64 / 96 / 128; tight display tracking; body max 68ch.

### Layout & components

- 12-column editorial grid with a 4/8 and 3/9 asymmetric bias; full-bleed covers.
- Paper cards with 1.5px ink rules, minimal shadows; tape/sticker accents only on expressive pages.
- **Light-table mode** for library/review: clean cream, contact-sheet grid, inspector rail.
- Components: InkButton, StampChip, PaperPanel, IndexTab, FieldRow, ProgressPress, SceneFrame, Cover, Plate, Spread, Colophon.
- Icons: custom 1.75px rounded line set, plus a small hand-drawn doodle library (arrows, stars, circles, underlines, tape, stamps).
- Texture: SVG grain (2–4%), halftone dots, paper fibres; never over body copy.
- Motion: 120–220ms press/spring, page-turn wipes, sticker stick; no long float/fade; reduced-motion fallback.

### Themes as a family

Keep IDs for backward compatibility, redesign their tokens:

- `playdate` → **Studio Day** (cream/coral, warmest, default).
- `paper` → **Gallery Paper** (cool paper, ink/teal, quieter).
- `gallery-dark` → **Night Studio** (deep ink, fluorescent coral/teal, not a simple inversion).
- Add **Riso** (two-ink experimental theme) if time permits.

Theme schema v2 adds optional `texture`, `shape`, `displayAlt`, `motion` tokens; old configs migrate with defaults. Recipe export remains data-only.

### Brand

- Wordmark: “ArtWrapped” set in Bricolage with a slightly off-register coral/teal shadow.
- Mark: a hand-cut “AW” sticker; keep the monogram idea but make it ownable.
- Assets: icon/favicon, OG image, installer icon, social avatar, share-card watermark.
- Voice: warm, plain, slightly funny; never “unlock your creative journey”.

---

## 7. Surface plans

### App shell

- **First run:** a cover page, not a settings form — “Make your first issue” with folder drop, year and sketchbook question.
- **Library:** “Contact sheet” — dense, art-first plates with date margin notes; filters as index tabs; review as a light table.
- **Issue summary:** cover-like panel with the year, edition number, counts and a clear “Play” stamp.
- **Date review:** light-table workspace with contact sheet + inspector; confidence as a physical margin tag; bulk-copy group as a paper clip/stack.
- **Scanning:** a “printing” progress surface with sheets/ink motion; no generic spinner.
- **Settings:** colophon-style sections, progressive disclosure; advanced JSON behind a “typesetter’s panel”.
- **Empty/error states:** annotations and doodles, not blank boxes.

### Player

- **Cover:** huge year/edition, artist name, cover art, issue metadata.
- **Chapter opener:** section number, month/season, one-line annotation.
- **Art plate:** work is uncropped on paper; caption as a museum label; date provenance as a small stamp.
- **Stat spread:** one number per page or a diptych; use editorial captions, not dashboard charts.
- **Compare:** gatefold first/last with a fold line and year progression.
- **Outro/colophon:** credits, counts, “made with ArtWrapped”, replay and share actions.
- **Controls:** an editorial footer with page count, speed, pause; no floating glass pill.

### Site

- Hero as the **cover of the current issue**; one strong line, one demo, one download.
- Demo as a flip-through: the player is the product, framed like a physical spread.
- “How dating works” as an annotated page with marginal notes, not a feature-card grid.
- Themes as a swatch book/catalogue, not three generic cards.
- Download as the back cover.
- Add a small “studio notes” / changelog page for credibility.

### Share cards & poster

First applied output after the system:

- 9:16 story card, 1:1 feed card, 4:5 portrait card.
- Templates: cover/year, one stat, first/last diptych, palette ribbon, full-year contact sheet.
- Export at 1080/2160 px; optional watermark/handle; privacy-safe (no paths/EXIF).
- Year poster: A3/printable grid of the year's plates with captions.
- QR code to the live demo or a static show export later.
- Cards use the same scene data and theme tokens; never screenshot the player.

### Docs and release assets

- README/site/screenshots all use the same visual system.
- Install icon, OG image, social preview, release banner.
- Screenshot set regenerated from demo data with Playdate/Studio Day.

---

## 8. Implementation plan

### Phase 0 — Direction lock (2 days)

- Pick Studio Annual vs Gallery Modern vs Toybox.
- Approve type trio, palette, texture level.
- Three quick prototypes: player cover, library contact sheet, share card.
- Audit current CSS/tokens and list hardcoded values.

**Gate:** written sign-off on direction + type + share-card scope.

### Phase 1 — Design foundation (4 days)

- Create `packages/design`: tokens, CSS variables, theme provider, primitives, doodle/texture assets.
- Add fonts and licensing notes.
- Theme schema v2 + migration mapping.
- Replace app/site base surfaces; no functional changes.
- Visual regression harness for key screens.

**Gate:** app shell, one player scene and site hero use tokens only.

### Phase 2 — Player + share cards (4 days)

- Rebuild Intro, Chapter, Art, Stat, Compare, Outro with the new scene frames.
- New motion system + reduced-motion variants.
- Share-card renderer (DOM/canvas) for 3 sizes; poster grid.
- Export flow: theme, watermark, privacy-safe metadata.

**Gate:** export a card/poster from the demo; scene screenshots match design.

### Phase 3 — App surfaces (4 days)

- Onboarding/cover, library contact sheet, issue summary.
- Date review light table + bulk copy stack.
- Scan progress, settings/colophon, empty/error states.
- Keyboard/focus and responsive pass.

**Gate:** full scan → review → play → share flow in new system.

### Phase 4 — Site + brand + docs (3 days)

- Rebuild hero, demo frame, dating page, theme catalogue, download back cover.
- Brand wordmark, mark, icon/favicon, OG and installer icon.
- Regenerate README/site screenshots and docs.

**Gate:** app, site and share cards visibly belong to one product.

### Phase 5 — QA, accessibility, migration (3 days)

- WCAG contrast/focus/reduced-motion checks.
- Visual regression and Playwright flows.
- Old theme/config migration.
- Performance check (textures/motion).
- Beta sanity pass with 3–5 artists.

**Gate:** no functional regression; all core screens audited.

**Total:** ~20 focused days (roughly 4 weeks), with the first reviewable prototype in ~1 week.

---

## 9. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Redesign delays functional work | Timebox Phase 0–1; share cards are the only new feature in this cycle |
| Taste debates stall progress | Decide one direction up front; use prototypes against real demo data |
| Zine aesthetic harms usability | Imperfection only in expressive layers; functional layer follows tokens and WCAG |
| Themes break existing configs | Schema v2 with defaults and migration; keep theme IDs |
| Texture/motion hurts performance | CSS/SVG textures, transforms only, reduced-motion, profile low-end |
| Share cards look like screenshots | Render from scene tokens, not player capture; design card templates separately |
| Font licensing | Use OFL Fontsource packages; document substitutions |
| Brand still feels generic | Commission/refine a proper AW mark; avoid AI-generated visual assets |
| Redesign before beta feedback | Run a small tester check at Phase 3; keep v0.1 available |

---

## 10. Success criteria

- One visual grammar across app, player, site, share cards and release assets.
- No hardcoded visual values outside the design package.
- WCAG AA on functional text/controls; reduced-motion mode passes.
- Share card and A3 poster generated from the demo in under a minute.
- Player 60fps on the demo; scan/show flows unchanged.
- Three themes look like a family, not three products.
- 3–5 beta testers prefer the redesign to v0.1 and can find Play/Download/review quickly.
- No functional regression in scan, dating, review, play or packaging.

---

## 11. Open decisions

1. **Direction:** Studio Annual (recommended), Gallery Modern, or Toybox.
2. **Typography:** Bricolage + Instrument Sans + DM Mono, or keep Fredoka as the display face.
3. **Theme naming:** keep `playdate`/`paper`/`gallery-dark` IDs for compatibility, or rename with aliases.
4. **Share cards in this cycle:** yes (recommended) or defer to a separate sprint.
5. **Texture level:** subtle paper (recommended) vs full riso/zine.
6. **Brand mark:** refine the AW monogram in-house, or commission an artist.
7. **Scope boundary:** redesign app + site + player + share cards; docs follow. No new analysis features this cycle.

---

## 12. Recommendation

Approve **Studio Annual**, the Bricolage/Instrument/DM Mono type system, and **share cards + poster** as the first applied output. Begin Phase 0 immediately. The redesign is roughly four focused weeks; the first prototype should be reviewable after one week, and the v0.1 app remains available while the 0.2 design branch is built.

This is the next best course of action because it raises perceived quality, creates the artifact people share, and turns the existing visual experiments into a system that every future feature can reuse.
