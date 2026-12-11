# ArtWrapped — Plan v2

**A local-first, highly customisable "Spotify Wrapped" for artists — with a public site and browser demo.**

Status: **prototype in progress** · Updated: 2026-12-10

> **Prototype status:** the vertical slice and the browser demo are running. Scanner, metadata dating, duplicate handling, show builder, player, themes, demo library, static demo site, unit/integration tests and Playwright smoke tests are built. See [docs/PROTOTYPE.md](./docs/PROTOTYPE.md). Packaging, date editing, SQLite migration, telemetry/update clients and full settings remain.

---

## 1. One-liner

Point ArtWrapped at a folder of drawings. It reads file metadata to reconstruct when each piece was made and plays a cinematic auto-slideshow of your year in art. Tune everything — themes, timing, chapters, stats, dating rules — or edit the JSON directly. Artwork and metadata stay on your machine; the only network features are update checks and anonymous telemetry, both opt-out at setup. The website exists only to show it off and link to the download.

---

## 2. Three surfaces

| Surface | What it is | Network behaviour |
|---|---|---|
| **ArtWrapped app** | Downloadable Electron program. Scans local folders, builds shows, plays them. | **Local-first.** Only two network features: update checks and anonymous telemetry, both opt-out at setup. No accounts, cloud, CDNs, or remote feature flags. |
| **Project site** | Static marketing + docs site. Screenshots, feature tour, download links, theme gallery. | Static hosting only (GitHub Pages by default; portable to any static host/custom domain). |
| **Browser demo** | The real player + story engine running on bundled sample art at `/demo`. Doubles as a theme/settings playground. | Loads only its own bundled assets. No upload, no file access, no telemetry. |

All three share `packages/core` (dating, stats, story engine), `packages/player` (React player), and `packages/config` (schema, presets, themes). Only the app touches the filesystem.

---

## 3. Principles

1. **Local by construction.** Artwork, metadata, and generated shows never leave the machine. The only network activity is update checks and anonymous telemetry — both explained and switchable off in first-run setup, and changeable later. No cloud, sync, or remote feature flags. The app remains fully usable offline.
2. **Configurable by design.** Every visible choice is a setting. Common options live in the UI; everything lives in a versioned JSON config with a published schema.
3. **Honest metadata.** Dates carry a source and confidence. The UI says "around May 2023 (from filename)" instead of inventing precision. Corrections are always possible.
4. **Transparent network use.** The two network features are documented field-by-field, open source, visible in an in-app network log, and off in one click.
5. **Open source and community-friendly.** Public repo, CI, tagged releases, shareable themes and "recipes" (settings + theme JSON). Themes are data, never executable code.

---

## 4. Scope for v1

### App — must have

- Add one or more library folders; scan recursively with progress and cancel.
- Resolve a "made on" date per file from metadata, with source + confidence.
- A **first-class settings system** (see §5): UI for common options, validated JSON for everything.
- Sketchbook-photo handling as a **setting**, not a hard-coded assumption (see §6).
- Pick a year (default: most recent with data) and build a chronological show.
- Play: intro → chapter cards → art → stat interstitials → compare/finale → outro.
- Controls: play/pause, prev/next, speed, restart, fullscreen, mute.
- Themes with live switching; auto-palette option derived from artwork.
- Handle portrait/landscape, huge files, corrupt files, undated pieces.
- Local index + thumbnail cache; instant re-runs.
- Import/export config, themes, and recipes.
- Reduced-motion support and keyboard navigation.
- Update checks and anonymous telemetry, both opt-out at setup, with an in-app view of exactly what is sent.

### Site — must have

- Hero, short pitch, feature highlights, screenshots/loop preview.
- Interactive demo using bundled art (theme + settings playground).
- Download buttons pointing at the latest GitHub Release; install instructions.
- Docs: quick start, settings reference, theme/recipe guide, privacy statement with telemetry/update details.
- GitHub link, license, changelog.

### Explicitly not in v1

- Accounts, cloud sync, sharing, social features.
- AI style/medium/subject detection.
- Video export / shareable image cards.
- Runtime plugin API (JSON themes/recipes only).
- Automatic download/install of updates (v1 checks for updates and links to the release; installing stays manual).
- Editing or modifying source files — read-only, always.

---

## 5. Customisation model

### 5.1 Layers and precedence

From lowest to highest priority:

1. Built-in defaults
2. Chosen built-in preset (e.g. "Gallery", "Scrapbook", "Neon")
3. Imported recipe (partial config + theme)
4. App config file (`artwrap.json`) — edited by UI or by hand
5. Per-library-root overrides (e.g. a sketchbook-photos folder with its own policy)
6. CLI flags / URL params (demo and headless runs only)

Merge rules: deep merge, arrays replace (not append), explicit `null` removes a value. Invalid config never crashes the app — it falls back to the last valid config and shows a readable error with the JSON path.

### 5.2 Settings groups

| Group | Covers |
|---|---|
| **Library & scan** | Roots, include/exclude globs, extensions, min size, recursion, hidden/system folders, duplicate strategy, screenshot handling, portable data mode |
| **Photos & captures** | Sketchbook-photo policy, camera/scanner detection, per-root overrides, whether captured work counts in stats |
| **Dating** | Editable source priority, confidence threshold, unknown-date handling, timezone, creative-year start month, custom filename/folder date patterns, manual overrides |
| **Selection & show** | Year, chapter grouping (month/quarter/season/none/custom), max pieces, sampling strategy, seed, ordering, include-undated |
| **Narrative & copy** | Scene toggles, which stats appear, artist name, show title, intro/outro text, custom stat labels and templates, locale/date format |
| **Playback** | Dwell times per scene type, transition style, Ken Burns intensity, speed options, loop, controls visibility, preload count, reduced motion |
| **Theme** | Palette (fixed or auto-from-art), colors, bundled/local fonts, backdrop, artwork fit/radius/shadow, grain, vignette, progress style, advanced custom CSS |
| **Audio** | Local track, volume, fade in/out, mute default |
| **Privacy & network** | Update checks, anonymous telemetry, endpoint override for forks/self-hosting, in-app network activity log, offline master switch |

Full key-by-key reference: [docs/CUSTOMIZATION.md](./docs/CUSTOMIZATION.md).

### 5.3 Themes

- CSS-variable driven, so a theme is a small JSON object (colors, fonts, backdrop, effects, progress style).
- Built-in themes ship with the app and are selectable live during playback.
- `paletteMode: "auto"` derives accent/surface colors from each artwork's dominant palette and interpolates smoothly between slides.
- Themes can be imported/exported as JSON, or embedded inline in a config.
- Advanced `customCss` is allowed (local file only; CSP blocks remote resources). Themes are data, not scripts.
- Bundled fonts (OFL-licensed) keep the app offline; users may point to local font files or installed family names.

### 5.4 Recipes

A **recipe** = named partial config + optional theme. It is the shareable unit: "Night Owl", "Minimal Gallery", "Scrapbook". Recipes can be committed to the repo, shared on the site later, or dropped into the app. Import prompt: *merge* or *replace*. Every recipe is validated against the schema.

### 5.5 Simple by default, deep on demand

- First-run wizard: pick folder(s), pick year, answer "do you photograph sketchbooks?", choose theme, and (once implemented) confirm update checks + anonymous telemetry with clear opt-outs. Nothing is sent before setup is completed; telemetry defaults off until then.
- Normal settings panel exposes the common options with sensible defaults.
- An "Advanced" tab is a schema-aware JSON editor with inline errors, revert, and export.
- Presets exist specifically so customisation never becomes a wall of toggles.

---

## 6. Sketchbook photos (resolved as a setting)

Photographing a sketchbook page means the file's date is the **capture** date, not necessarily the **drawing** date. v1 treats this explicitly:

| `photos.sketchbook` | Behaviour |
|---|---|
| `exclude` | Camera/scanner captures are skipped entirely. |
| `include` | Included, dated by normal rules; labelled as "captured". |
| `capture-date` | Included and dated by EXIF capture time (best available approximation); marked `dateKind: "captured"`. |

- **Default:** `capture-date`, with the first-run wizard asking whether the user photographs sketchbooks.
- **Detection hints:** camera `Make`/`Model` EXIF, scanner software tags, folder names (`sketchbook`, `photos of art`, `scans`), and image characteristics. Detection is a *suggestion*, never a silent deletion.
- **Per-root override:** e.g. `D:/Art/Digital` uses normal dating, `D:/Art/Sketchbook Photos` uses `capture-date`.
- **UI language:** "Captured 12 May" instead of "Drawn 12 May"; the review/list view exposes the date kind.
- **Stats:** `includeInStats` toggle; shows can report "143 pieces, including 12 photographed sketchbook pages."
- **Manual correction** always wins over the policy.

---

## 7. Distribution: GitHub, site, and demo

### 7.1 Repository

- Public monorepo, license to be chosen (MIT recommended for a tool like this).
- CI on every PR: typecheck, lint, unit tests, build app + site + demo.
- Tagged releases build installers and portable archives, uploaded to GitHub Releases.
- Issue templates, `CONTRIBUTING.md`, `CHANGELOG.md`, `docs/`.
- No secrets. The telemetry client and event schema are open source; the collector endpoint and retention policy are documented.

### 7.2 Site

- Static Vite + React site (`apps/site`), deployed via GitHub Actions to GitHub Pages (custom domain later; base path configurable).
- Content: pitch, looping preview, **interactive demo**, theme gallery, screenshots, download CTA, quick start, privacy page (including the full telemetry/update breakdown), GitHub links.
- Demo CTA sits next to the download CTA: "Try it in your browser" vs "Download for Windows".
- Same React/player code as the app, so the demo can't drift from the real thing.

### 7.3 Demo

- Loads a bundled mini-library (~25–40 pieces) from a manifest; fabricated-but-realistic dates and a few camera-photo samples to show off the sketchbook policy.
- Runs entirely client-side: story engine + player from the shared packages. No server, no file access, no upload, no telemetry.
- A "Playground" panel exposes theme, chapter grouping, pacing, stat toggles, and the sketchbook policy (with simulated camera samples).
- State is shareable via URL params, so links like `?theme=gallery-paper&chapters=quarter&sketchbook=capture-date` can be posted.
- Optional stretch: "preview your own folder" using the File System Access API on Chromium — still 100% local, nothing uploaded.

### 7.4 Download & packaging

- **Electron** for v1: bundles Node, so the scanner, `sharp`, and SQLite work identically on every machine, and `electron-builder` produces a normal installer.
- Windows NSIS installer + portable ZIP first; macOS/Linux after the experience is proven.
- Update *checks* are opt-out and notify when a newer release exists; downloads/installs stay manual in v1 (no silent auto-update).
- Trade-off: ~100–150 MB. Tauri can be evaluated later for a lighter build, since `packages/core` is runtime-agnostic.

### 7.5 Enforcing local-first

- CSP with no remote origins; all fonts/images/audio bundled.
- Renderer runs with `contextIsolation`, `nodeIntegration: false`, sandboxed preload, denied navigation.
- Network access is restricted to the two allowlisted clients: update check and telemetry. No remote feature flags, ads, CDNs, or third-party crash-reporting SDKs.
- CI audit: scan built assets for remote URLs, allow only the documented endpoints, and test the app with networking disabled.
- E2E tests assert that opting out at setup produces zero telemetry/update requests.
- External links (GitHub, docs) open in the system browser only on explicit user click.

### 7.6 Updates and telemetry (the only two network features)

Both are presented during first-run setup, with a one-click opt-out once that wizard ships, and can be changed later in Settings → Privacy. If either is off, its client is never started. The prototype defaults telemetry off and has no clients yet.

**Update checks**

- Fetch a static `latest.json` from the project site (version, release notes URL, download URL) at startup and at most once every 24 h; "Check now" is manual.
- Compare versions locally, show a non-blocking notice, and link to the release page. Never download or install silently.
- Sends only a normal HTTPS request; the host sees an IP address like any web request. No install ID or machine details.
- Can be disabled independently of telemetry.

**Anonymous telemetry**

- Purpose: know which features are used, which platforms break, and where the app crashes, so v1.1 can be prioritised.
- Sends: a random install ID (generated locally, not derived from hardware), app version, OS family/version, architecture, locale, coarse session/feature counters, bucketed library sizes (e.g. "500–999 pieces"), enabled theme/preset IDs, and error codes with counts.
- Never sends: file paths, folder names, filenames, image content, EXIF, artwork metadata, artist name, user-entered text, usernames, or precise timings that could fingerprint a library.
- Events are batched and sent over HTTPS to the project's collector, with retry and a local queue. Offline use is normal; failures are silent and never block the UI.
- Opting out immediately stops the client and deletes any queued, unsent events. A "Clear telemetry data" action also rotates the install ID.
- An in-app **Network activity** panel lists every endpoint and the last payload sent, so users can verify the claims without a proxy.

**Transparency**

- [docs/PRIVACY.md](./docs/PRIVACY.md) documents every event, field, retention period, and endpoint.
- The client is in the public repo; the collector is either open source or has a documented schema.
- Retention: raw events kept ≤ 90 days, then aggregated; no cross-site tracking, no selling, no advertising.

---

## 8. Stack & repo layout

**npm workspaces monorepo** (prototype uses npm; pnpm is a later option)

```
artwrapped/
  apps/
    app/            Electron app: main (scan/index), preload, React renderer
    site/           Static site + demo (planned)
  packages/
    core/           Pure logic: dating, stats, story engine, sampling
    config/         Zod schema, defaults, presets, theme validation, migrations
    player/         Shared React player, scene components, theme CSS vars
  fixtures/
    demo-art/       Generated demo library + manifest of expected dates
  scripts/          Demo generator, timestamp helper, Playwright smoke
  docs/
  .github/workflows/
```

| Concern | Choice | Notes |
|---|---|---|
| App shell | Electron + electron-vite | Reliable packaging, full Node filesystem access |
| UI | React + TypeScript + Framer Motion | Shared with demo |
| Metadata | `exifr` | EXIF/XMP/IPTC |
| Images | `sharp` | Thumbnails, dimensions, dominant colors |
| Index | JSON cache now; `better-sqlite3` planned | Prototype avoids native rebuild; migrate behind a store interface |
| Config | `zod` + generated JSON Schema | Validation, editor autocomplete, docs |
| Styling | CSS variables + CSS Modules | Themes are just token overrides |
| Updates | Static `latest.json` + semver compare | Opt-out; no auto-install (not built yet) |
| Telemetry | Anonymous event client + small collector | Opt-out; documented schema, ≤ 90-day retention (not built yet) |
| Tests | Vitest + Playwright | Unit, integration, Electron smoke, demo E2E |
| Packaging | electron-builder | NSIS installer + portable ZIP (not built yet) |
| Site deploy | GitHub Actions → Pages | Live at https://tasenjo80.github.io/ArtWrapped/ |

**Native-module risk:** `sharp` is N-API-based and already works in Electron. Adding `better-sqlite3` later will require an electron-rebuild/package spike.

The main process no longer needs a local HTTP server: the renderer talks to it over a narrow, typed IPC bridge. The scanner/indexer sits behind a service interface, so a headless CLI could reuse it later.

---

## 9. Metadata & dating strategy

### 9.1 Discovery

- Formats: `jpg/jpeg`, `png`, `webp`, `avif`, `gif` (first frame), `tif/tiff`, `bmp`. HEIC and PSD are stretch goals (PSD needs flattened-preview extraction).
- Recursive walk; skip hidden/system dirs, `node_modules`, thumbnail caches, junk files.
- Skip files below a configurable minimum long edge (default 200 px) unless explicitly included.
- Optional screenshot filtering (filename patterns + known signatures) — configurable.
- Deduplication: exact hash for identical files; perceptual hash (dHash) for re-exports/variants. Keep the best copy (largest / newest / highest-confidence date, configurable), remember the rest.

### 9.2 Date candidates

| Priority | Source | Typical confidence | Notes |
|---|---|---|---|
| 1 | EXIF `DateTimeOriginal` (+ offset, subsec) | 0.95 | Camera/phone captures |
| 2 | XMP `photoshop:DateCreated`, IPTC date | 0.90 | Common in exported digital art |
| 3 | Explicit filename date (`2023-05-12`, `20230512`) | 0.80 | Supports user-defined patterns |
| 4 | Folder year/month (`/2023/05/`) | 0.65 | Weak alone, good corroboration |
| 5 | Filesystem birthtime | 0.60 | Strong on local NTFS; resets on copy |
| 6 | Filesystem modified time | 0.35 (0.62 when creation is later) | Often export/copy time; promoted when the copy signal is clear |
| 7 | Unknown | — | Kept in an "undated" bucket |

The priority order is a **setting** (`dating.priority`), as are confidence thresholds and custom date patterns.

### 9.3 Resolution rules

1. Collect all candidates; persist source + confidence for each.
2. Reject implausible dates: future, before ~1990, or before the format existed.
3. Apply the sketchbook/capture policy when camera or scanner capture is detected.
4. Detect copies: a recent birthtime paired with an older filename/folder date → distrust filesystem dates. If creation is later than modification, treat creation as a copy time and promote the modified time.
5. Choose the highest-confidence plausible candidate; break ties toward the earliest.
6. Store chosen date, `dateKind` (`made` / `captured` / `scanned` / `unknown`), source, confidence.
7. Manual overrides beat everything and survive rescans.
8. Group by local calendar date; only show times when an explicit offset exists.

### 9.4 Derived fields

Dimensions, orientation, aspect ratio, format, bytes; exact + perceptual hashes; dominant color palette; thumbnail (~1600 px long edge) + micro-thumbnail (timeline strip); session clustering (pieces within a few hours).

### 9.5 Storage

SQLite (target): `roots`, `artworks`, `date_candidates`, `overrides`, `scans`, `stats_cache`. Thumbnails and DB in app data (`%APPDATA%\ArtWrapped`) — or next to the app in portable mode. Incremental scans key on `path + size + mtime`; unchanged files are never re-read.

**Prototype:** a JSON `index.json` holds the same artwork records and thumbnails are keyed by content hash. It is deliberately isolated behind the main-process persistence functions so the SQLite swap does not touch the UI or scanner logic.

---

## 10. Slideshow experience

### 10.1 Narrative arc

1. **Cold open** — year, piece count, date range.
2. **Chapters** — month/quarter/season/custom (configurable); chapter card then that period's art chronologically. Sparse periods merge.
3. **Interstitials** — 1–2 stats after each chapter, tied to what was just shown where possible.
4. **Finale** — busiest month/day, canvas-shape mix, first vs. last piece side by side.
5. **Outro** — totals and closing card.

Typical length: 45–80 art slides ≈ 4–8 minutes at default pacing.

### 10.2 Stats (v1)

All individually toggleable, with editable labels/templates:

- Total pieces and drawing days.
- Busiest month and single day.
- Median gap between drawing days; longest break.
- Most common canvas shape and format mix.
- First and last piece.
- Captured/photographed works count (when enabled).

Only show a stat when the sample supports it.

### 10.3 Selection & ordering

- ≤ ~80 pieces: include everything.
- More: sample proportionally by period, always keeping first/last and favourites; cap configurable.
- Chronological by default; deterministic seed so the same library + year + seed reproduces the same show.
- Exclude duplicates, tiny images, hidden pieces; optionally include undated works in a side chapter.

### 10.4 Visual language

- Dark gallery stage by default (themes can invert it); artwork uncropped on a blurred, color-matched backdrop.
- Seeded Ken Burns moves, 400–700 ms crossfades; intensity configurable down to off.
- Large restrained typography; minimal chrome; auto-hiding controls.
- Optional grain/vignette; theme-driven radius/shadow.
- `prefers-reduced-motion`: fades only, no zoom/pan (overridable in settings).

### 10.5 Playback engine

- Scene state machine: `intro → scene(i) → … → outro`; scene types `intro`, `chapter`, `art`, `stat`, `compare`, `outro`.
- Per-scene durations from config; preload the next two images; bounded memory.
- Missing/corrupt files skipped with a non-blocking notice.
- Controls: Space, ←/→, F, R, M, Esc; click zones on touch; speed presets configurable.
- Empty year → guided empty state.

### 10.6 Audio

Local file only, fade in/out, volume, mute default. No beat-sync. The app ships silent; licensing is the user's responsibility.

---

## 11. Architecture

### 11.1 Main process

- Scanner/indexer (fs walk, exifr, sharp, SQLite) in a worker thread to keep the UI responsive.
- Settings, themes, recipes, migrations.
- Thumbnail cache keyed by content hash.
- No artwork, paths, or metadata leave the machine. The only outbound clients are the opt-out update checker and telemetry sender, isolated in their own module.

### 11.2 IPC surface (typed via preload)

```
roots:list / roots:add / roots:remove
scan:start / scan:cancel / scan:progress (events)
library:query
show:build
thumb:get
artwork:update          // date override, hide, favourite
config:get / config:set / config:import / config:export / config:reset
theme:list / theme:get
privacy:get / privacy:set    // update + telemetry toggles
privacy:activity             // endpoints + last payload for the in-app log
```

- Serve thumbnails by hash; never accept arbitrary paths.
- Validate every path is inside a registered root.
- `contextIsolation`, sandboxed preload, denied navigation, no `shell` except explicit external links.

### 11.3 Story engine (pure)

```ts
buildShow(artworks, config, { seed }) => Scene[]
```

Given a JSON snapshot, the show can be built and played without any scanner — exactly how the demo works and how visual development stays fast.

---

## 12. Milestones

| # | Milestone | Est. | Exit criteria |
|---|---|---|---|
| M0 | Monorepo + packaging spike | 1 d | npm workspace, CI, Electron shell, **packaged app using `sharp` + SQLite**, site skeleton |
| M1 | Config + scan/index + wizard | 2 d | Zod schema + JSON Schema, defaults/presets, first-run wizard with opt-out network choices, add folder → progress → thumbnails, incremental rescan |
| M2 | Dating + sketchbook policy | 2 d | Candidate extraction, editable priority, confidence shown, capture policy + per-root overrides, year grouping |
| M3 | Player + themes | 2–3 d | Scene state machine, Ken Burns, controls, live theme switching, auto palette, recipe import/export |
| M4 | Story + stats + full settings UI | 2 d | Chapter/stat scenes, deterministic sampling, all settings wired, advanced JSON editor |
| M5 | Site + demo + privacy + release | 2 d | Pages deploy, demo with playground, download CTAs, update checker + anonymous telemetry + privacy docs, tagged installer + portable ZIP |
| M6 | Hardening | 1–2 d | 2k-file library smooth, offline + opt-out network audit, reduced motion, error/empty states, Playwright coverage |

**Total: roughly 2.5 focused weeks.** M0's packaging spike and M2's dating logic carry the most risk.

**Built so far (prototype):** M0 without packaging; M1 scanner/config view without the wizard or incremental rescan; M2 with the capture policy; M3 player with three themes and without auto-palette/recipes; M4 story/stats with a partial settings UI; M5 demo site with playground, without packaging/privacy clients. See [docs/PROTOTYPE.md](./docs/PROTOTYPE.md).

### v1 acceptance criteria

- App is fully functional with networking disabled.
- With updates/telemetry opted out at setup, zero requests are made; with them on, only the documented endpoints are contacted.
- The in-app network activity log matches what is actually sent.
- 500+ mixed images scan with progress, cancel, and a fast incremental rescan.
- ≥ ~80% of files land in a dated bucket with an explainable source; the rest are visibly undated.
- Sketchbook policy changes inclusion, `dateKind`, and stats for a flagged folder, per root.
- Show plays unattended start-to-finish; art is never cropped; orientations handled.
- Same year + seed reproduces the same show.
- Config/theme/recipe import-export round-trips; invalid JSON explains the failing path without crashing.
- Demo works on the GitHub Pages subpath and can switch themes and settings live.
- A tagged release produces an installer and portable ZIP.

---

## 13. Testing & QA

- **Unit:** date-resolution fixtures (EXIF, XMP, filenames, copy scenario, timezone, future dates), config merge/precedence, schema migrations, stats, sampling determinism, theme validation, telemetry payload shape (no paths/PII), update version comparison.
- **Integration:** scan a fixture library and assert the index, thumbnails, dedupe.
- **E2E:** Playwright for the demo site (play, theme switch, URL params) and an Electron smoke test (scan fixture → play).
- **Network audit:** CI allowlists the two documented endpoints; E2E asserts zero requests when opted out and only allowlisted requests when opted in; manual run with networking disabled.
- **Privacy:** opting out clears the telemetry queue; install-ID rotation works; the network activity log matches captured requests.
- **Visual QA:** transitions, orientation matrix, long titles, sparse years, undated-only libraries.

---

## 14. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Metadata lies (copies, exports, screenshots) | Multi-source scoring, copy detection, confidence labels, manual overrides, date-kind language |
| Customisation becomes overwhelming | Presets, first-run wizard, progressive disclosure, schema-validated advanced JSON |
| Native modules break packaging | `sharp` is N-API and works; spike `better-sqlite3` when it is added; pin Electron versions |
| Demo drifts from the app | Shared `core` + `player` + `config` packages; demo builds in CI |
| Demo art licensing | Use original/CC0 art with explicit attribution; keep manifest documented |
| Electron size/security concerns | Context isolation, CSP, no remote content, no Node in renderer; revisit Tauri later |
| Config drift across versions | `version` field + migrations; unknown keys warn, never crash |
| Scope creep (AI, cloud, plugins) | Explicit v1 non-goals; parking lot for later |
| Telemetry distrust | Open-source client, documented payloads, in-app network log, CI endpoint allowlist, opt-out tested in E2E, queue deletion on opt-out |
| Update check becomes a tracking channel | Static `latest.json` fetch with no install ID or machine details; independent opt-out |

---

## 15. Decisions & open questions

**Resolved**

- **License:** MIT.
- **Repo:** [github.com/tasenjo80/ArtWrapped](https://github.com/tasenjo80/ArtWrapped).
- **First release platform:** Windows first.
- **App shell:** Electron.
- **Site hosting:** GitHub Pages project subpath initially; custom domain later.
- **Demo art:** generated placeholders for now.
- **Windows signing:** unsigned beta, with the SmartScreen warning documented.

**Open**

1. **Beta network posture:** confirm v0.1 ships fully offline, with update checks and telemetry landing in v0.3.
2. **First-run wizard:** confirm it should ask about sketchbook photos, theme, and the two opt-out network choices (recommended).
3. **Telemetry backend:** small serverless collector (e.g. Cloudflare Worker) or self-hosted? Default retention ≤ 90 days — confirm.
4. **Update source:** static `latest.json` on the site (recommended) or query GitHub Releases directly?
5. **Beta testers:** identify 3–5 artists with real folders.
6. **Custom domain:** decide before public launch.

---

## 16. Parking lot — features to brainstorm next

- Artist "archetypes" from work patterns (night owl, weekend warrior, marathon sessions).
- Style evolution: January vs. December, year-over-year.
- Streaks, productivity calendars, "most redrawn subject".
- Shareable Wrapped cards / short video export.
- Medium and palette detection.
- Multi-year "career wrapped".
- Theme gallery and community recipe sharing.
- Plugin API (post-v1) and a headless CLI renderer.
- Gallery mode outside the Wrapped flow.
- "Preview your own folder" in the browser via File System Access API.

---

## 17. Immediate next step

The demo site and scanner extraction are built. Follow [docs/ROADMAP.md](./docs/ROADMAP.md): **Phase 2 — date review and overrides**, then Windows beta packaging, real-library performance, full customisation, onboarding/privacy, and v1.0. The open questions above can be settled in parallel.
