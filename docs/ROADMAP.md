# Next Steps Roadmap

Status: v0.4.1 shipped · v1.0 next · 2026-12-14

The prototype vertical slice is running and the static demo site is live. v0.2.0, date review, Windows packaging, the v0.3 store, migration, incremental scanning, scan isolation, renderer query layer, settings/profile surface, and the v0.4 onboarding/update/privacy work are complete, with the v0.4.1 setup/network patch. Plans: [REAL-LIBRARIES.md](./REAL-LIBRARIES.md), [PHASE-4-RENDERER.md](./PHASE-4-RENDERER.md), [V0.4-PRIVACY-ONBOARDING.md](./V0.4-PRIVACY-ONBOARDING.md). See [PROTOTYPE.md](./PROTOTYPE.md).

This roadmap is about turning that slice into something people can try, trust, download, and customise.

---

## 1. Where we are

**Proven**
- Folder scanning, EXIF/name/folder/filesystem dating, confidence, copy detection, dedupe.
- Sketchbook-photo policy, captured/scanned date kinds, per-root config support.
- Show engine: years, chapters, sampling, stats, compare, outro.
- Player: Ken Burns, transitions, controls, fullscreen, speed, themes.
- Date review, overrides, bulk repair, hide/favourite.
- Studio Annual visual system across app, player and site.
- Static demo site with the shared player, playground and shareable URL state.
- Generated demo library covering the awkward metadata cases.

**Not built yet**
- SQLite, incremental scanning, worker-thread scanning.
- Full settings UI, recipes, theme editor.
- First-run wizard, update check, telemetry.
- Share/export features, audio, full accessibility pass.

---

## 2. Guiding sequence

**Immediate next track:** v1.0 polish in [ROADMAP.md](./ROADMAP.md). v0.4.1 shipped the onboarding, opt-out update checks, privacy panel, multi-folder setup fix and network hardening. Analytics stays parked for v1.0, alongside accessibility, share cards, audio and the theme/recipe gallery.

1. **Make it showable** — a static demo site using the real player.
2. **Make it trustworthy** — users must be able to correct dates before a public beta.
3. **Make it downloadable** — Windows installer + portable EXE + release automation.
4. **Make it scale** — real libraries, faster rescans, stable storage.
5. **Make it yours** — full settings, themes, recipes.
6. **Make it responsible** — onboarding, opt-out update check + telemetry, network transparency.
7. **Make it polished** — accessibility, audio, docs, galleries, v1.0.

The order is deliberate: date trust and the demo matter more than SQLite; network features matter less than a working beta and add a trust/compliance surface, so they come after the public beta ships fully offline.

---

## 3. Release plan

| Release | Theme | Highlights | Gate |
|---|---|---|---|
| **Demo site** | Show it off | Static site + interactive demo using bundled art and the real player | Demo plays start-to-finish on GitHub Pages; playground + shareable URLs |
| **v0.1 public beta** | Trustworthy & shareable | Date review + overrides + bulk repair, Windows installer/portable, GitHub release, download CTA | **Shipped** |
| **v0.2 Studio Annual** | Visual refresh | Design system, app/player/site restyle, theme aliases, no new core features | **Shipped** |
| **v0.3.0 Real libraries + settings** | Speed, scale and control | SQLite index, incremental multi-root scan, utility-process scanner, paginated library, full settings, profile import/export | **Shipped** |
| **v0.4.0 + 0.4.1 Onboarding + updates** | Trust and first-run | Four-step wizard, upgrade network sheet, opt-out update checks, privacy panel, network activity, setup multi-folder fix | **Shipped** |
| **v1.0** | The customisable release | Theme/recipe gallery, share cards/MP4, audio, opt-in telemetry, accessibility polish, docs | Stable release quality; platform decision for macOS/Linux |
| **Post-v1** | Feature brainstorm | Style evolution, streaks, archetypes, etc. | Chosen from beta feedback, not speculation |

v0.1 through v0.3 ship with **no network features**. v0.4 adds opt-out update checks only after a privacy choice; analytics is shelved for v1.0 and will be opt-in. The privacy page will say exactly that.

---

## 4. Phases in detail

### Phase 1 — Public demo site (2–3 focused days)

**Goal:** a link that shows the experience immediately, with no install.

- Extract the scanner from `apps/app/src/main` into a Node-only `packages/scanner` (used by the app, tests, and the demo build script). It already has no Electron dependency.
- Add a demo-bundle script:
  - Scan `fixtures/demo-art`.
  - Emit a path-safe `demo.json` (no absolute paths).
  - Copy/convert full-size and thumbnail WebP assets into `apps/site/public/demo/`.
  - Keep the bundle generation in CI so it cannot drift from the fixtures.
- Scaffold `apps/site` (Vite + React) with the shared `core`, `config`, `player` packages.
- Page structure:
  - Hero + looping/live demo.
  - "How dating works" section with a sample source/confidence breakdown.
  - Theme switcher and small playground (chapters, show length, sketchbook policy simulation, pacing).
  - Download CTA (placeholder until v0.1).
  - Privacy, GitHub, docs.
- Shareable demo state via URL params (`?theme=gallery-paper&chapters=quarter&sketchbook=capture-date`).
- Deploy workflow to GitHub Pages with a configurable base path; OG image and favicon.
- Playwright test: demo loads, plays, changes theme/chapters, ends cleanly; no requests beyond its own assets.

**Done when:** the demo is live on Pages, works from a shared URL, and visually matches the app.

**Status:** built and live at https://tasenjo80.github.io/ArtWrapped/ (GitHub Pages workflow).

### Phase 2 — Date review and overrides (2–3 focused days)

**Status:** complete. Date review, overrides, hide/favourite and bulk copy repair are built and tested; v0.1.0 is packaged.

- Add an overrides store keyed by root + relative path:
  - `date`, `precision` (day/month/year), `dateKind`, `hidden`, `favorite`, `note`.
- Merge overrides after scanning; manual dates use `source: manual`, confidence 1.0.
- Review screen:
  - Sort/filter by unknown, low confidence, source, captured, duplicate.
  - Show every candidate and why the chosen date won.
  - Edit date + precision; hide from show; favourite; clear override.
  - Search by filename.
- Persist overrides across rescans; flag missing files instead of silently dropping overrides.
- **Bulk copy repair:** detect pieces sharing one creation day, show them as a group, preview the modified-time dates, and let the user spread the group in one action. This is the user-side counterpart to the scanner's creation-after-modification fix.
- Show engine honours hidden pieces (excluded from art and stats) and favourites (selection bias).
- Tests: override survival, date edits change the show, hidden affects stats, duplicate handling.

**Done when:** scanning a messy real folder, every visible date can be corrected from inside the app, and the change immediately affects the show.

### Phase 3 — Windows beta release (2–3 focused days)

**Goal:** a downloadable v0.1.0 that people can run without a dev environment.

**Status:** complete. Installer, portable EXE, icon and release workflow are in place; the release is unsigned.

- Add `electron-builder`:
  - Windows NSIS installer + portable EXE.
  - App icon, product name, `appId`, version, license.
  - Include `out/`, production deps (`sharp`, `exifr`, `picomatch`); verify `sharp` loads in the packaged app.
  - Unpacked `--dir` build first, then installer; test on a clean Windows profile.
- Add packaged-app smoke test: launch, scan `fixtures/demo-art`, play, exit.
- GitHub setup:
  - Repo metadata, **MIT license**, README screenshots, issue templates, changelog.
  - CI: typecheck, tests, build, site build, smoke.
  - Release workflow on tags: build Windows artifacts, checksums, attach to GitHub Release.
  - Pages workflow for the site.
- Download CTA points to the latest release. Update checks later use the GitHub Releases API.
- Document unsigned-build SmartScreen warning; code signing deferred.

**Done when:** a clean Windows machine can download, install (or run portable), choose the demo folder, and finish a show.

**Public beta gate:** Phase 1 + 2 + 3 complete, plus 3–5 artists testing real folders.

### Phase 4 — Real libraries and performance (~15 focused days)

**Goal:** a 2,000-file library is pleasant, not just survivable. Full plan: [REAL-LIBRARIES.md](./REAL-LIBRARIES.md). Renderer plan: [PHASE-4-RENDERER.md](./PHASE-4-RENDERER.md).

**Status:** complete. SQLite, incremental multi-root scanning, utility-process scans, 480px thumbnails, snapshot/page queries, virtualized library, detail-on-demand review and main-side show building are built. Packaged smoke passes.

### Phase 5 — Full customisation (complete · 2026-12-14)

**Goal:** deliver on "as customisable as possible" without turning the UI into a wall of toggles. Full plan: [REAL-LIBRARIES.md](./REAL-LIBRARIES.md).

- Settings surface with Library, Photos, Dating, Show, Scenes, Copy, Playback, Look and Advanced JSON.
- Every active config key is reachable; audio/network stay out until their clients exist.
- Validate, reset, import and export; per-root sketchbook overrides; save-impact prompts.
- Profile import/export round-trips config plus overrides, with a summary and missing-root warnings.
- Config-only and overrides-only exports; the generated JSON Schema lives at `docs/schema/config.schema.json` (`npm run schema`).
- Theme import/export and a visual theme editor remain v1.0 polish.

**Done when:** every documented setting that affects the current app is reachable without hand-editing JSON, and a profile round-trips.

### Phase 5b — Shareable moments (2–3 focused days)

**Goal:** give the show a reason to leave the app. Wrapped spreads through sharing.

- **Share card export:** one-click PNG of the intro, a chosen stat, or the first-vs-last compare, with the artist's name and year.
- **Short MP4 export:** record the player (or render scenes offscreen) at 1080p; start with a fixed theme and no audio, then add optional local audio.
- Keep the simple share card ahead of video: it is reusable on socials and much cheaper to ship.
- Site: "Make a share card" demo CTA and example cards.
- Accessibility/captions baked into exported cards.

**Done when:** a user can export a polished still from the demo/app and post it without editing.

### Phase 6 - Onboarding, privacy, and updates (complete · 2026-12-14)

**Goal:** first-run confidence and opt-out update checks, done transparently. Full plan: [V0.4-PRIVACY-ONBOARDING.md](./V0.4-PRIVACY-ONBOARDING.md).

- Four-step wizard: welcome, folder(s), sketchbook/theme/artist name, updates & privacy.
- v0.3 upgrade gets a one-time network-choice sheet; no request before the choice.
- Update checker:
  - GitHub Releases API (`releases/latest` for stable, a releases page for beta).
  - Startup + 24 h check, manual "Check now", non-blocking notice, link to release.
  - Never downloads/installs silently; opt-out and `offlineMode` stop all requests.
- In-app Network activity panel listing update requests and response summaries.
- Renderer HTTP(S) blocked; production CSP tightened; local-network E2E covers zero requests off and one request on.
- `docs/PRIVACY.md` and the site privacy page match the update-only build.
- Analytics is **shelved for v1.0**: opt-in, allowlisted and collector-backed. No telemetry code or endpoint in v0.4.

**Gate met:** updates off or offline mode makes zero requests; updates on contacts only the GitHub Releases API; 72 tests, onboarding/network smokes, packaged smoke and legacy migration pass.

### Phase 7 — v1 polish (3–4 focused days)

- Accessibility: focus states, screen-reader captions, contrast, touch targets, keyboard help.
- Optional local audio with fade/mute; never bundled licensed music.
- Empty/error states, partial scans, missing roots, corrupt config.
- Site docs, quick start, troubleshooting, contributing guide.
- Theme/recipe gallery curation.
- **Evaluate macOS sooner:** artists are disproportionately on Mac/iPad. Package the Electron app for macOS after the Windows beta and test permission/scanning behaviour; iPad is a separate product decision.
- Decide macOS/Linux packaging and code signing; decide whether auto-install is ever in scope.
- v1.0 acceptance pass: fresh install → scan → fix dates → play → export config.

**Total estimate:** ~19–27 focused days to v1.0, plus beta feedback time. The demo and beta can be in front of people after Phases 1–3 (~7–9 days).

---

## 5. Why this order

| Choice | Reason |
|---|---|
| Demo before installer | Cheapest way to get reactions; the player is already built and shared. |
| Date review before public beta | Wrong dates are the core failure mode; users need a fix without editing files. |
| Packaging after date review | A beta download should be usable, not just launchable. |
| SQLite after beta | Benchmark first; beta libraries will reveal the real bottleneck. JSON may survive longer than expected. |
| Network features after beta | Update/telemetry add trust, legal, and infrastructure work; the beta can ship fully offline. |
| Customisation after trust | Themes are delightful; correct dates are non-negotiable. |
| Feature brainstorm after feedback | Avoid building speculative features before real artist input. |

---

## 6. Sprint log

**Sprint 1: demo site — complete**

- Scanner extracted to `packages/scanner`.
- `scripts/build-demo.ts` generates a path-safe demo bundle + WebP assets.
- `apps/site` built with hero, interactive demo, dating trail, themes, customisation, privacy and download sections.
- Playground covers year, chapters, length, sketchbook policy and theme; state is stored in the URL.
- GitHub Pages workflow + Playwright site smoke test added.
- `README` now points at the live demo URL.

**Sprint 2: date review and overrides — complete**

- Overrides store keyed by root + relative path.
- Review screen with source/candidate detail, date editor, hide and favourite.
- Bulk copy repair: group shared creation days and spread by modified time.
- Show engine honours overrides, hidden pieces and favourites.
- Tests for override survival and show/stat changes.

**Sprint 3: Windows beta — complete**

- Electron-builder NSIS installer + portable EXE, icon, unsigned.
- Packaged-app smoke test passed against `release/win-unpacked`.
- Release workflow and checksums added.
- Site download CTA points at the latest GitHub Release.
- v0.1.0 tagged and released.

**Sprint 4: Studio Annual — complete**

- Design research, Studio Annual direction and token package.
- Visual overhaul across app, player and demo site; theme IDs renamed with aliases.
- AI-design trope audit and corrections; screenshots and docs refreshed.
- v0.2.0 tagged and released.

**Sprint 5: Real libraries and settings — complete**

- v0.3 research and plan: [REAL-LIBRARIES.md](./REAL-LIBRARIES.md).
- Benchmark harness and v0.2 baseline recorded for 100 / 500 / 2k / 5k files.
- 2k baseline: 102 s cold, 4.6 s warm thumbs, 640 MB of thumbnails.
- SQLite store (`node:sqlite`), schema v1, legacy index import/archive and override mirror complete.
- Store tests, legacy migration smoke and packaged DB smoke pass.
- Incremental multi-root scanner complete: stat fast path, content-hash verification, soft-delete/restore, per-root policy, Add folder.
- 2k incremental benchmark: 212 ms warm, 5.9 s for 100 changed files. Cold scan still thumbnail-bound.
- Utility-process scanner, cancel action, 480 px thumbs and on-demand previews complete.
- Final benchmarks: 2k cold 18.9 s / warm 255 ms; 5k cold 50.0 s / warm 638 ms; thumbs 14.6 MB / 36.5 MB.
- Renderer query layer complete: snapshot bootstrap, override-aware store pages, virtualized library, detail-on-demand review, bulk groups and main-side show building.
- No full library crosses the renderer boundary; 68 tests, legacy migration and packaged smoke pass.
- Settings surface complete: grouped fields, per-root sketchbook overrides, advanced JSON, reset and save-impact prompts.
- Profile import/export round-trips config plus overrides, with summary and missing-root warnings. Config-only and overrides-only exports included.
- JSON Schema generated at `docs/schema/config.schema.json` with `npm run schema`.
- Release rerun: 2k cold 18.9 s / warm 255 ms; 5k cold 50.0 s / warm 638 ms; 100/250 changed files in 1.1 s / 5.3 s; thumbs 14.6 MB / 36.5 MB.
- Legacy migration now builds a v0.2-shaped data dir (config, index, overrides, 1600 px thumbs) and verifies archive, overrides and thumb-to-preview migration.
- Packaged smoke passes against the 0.3.0 build; version bumped, tagged and released.

**Next:** v1.0 - accessibility, share cards/MP4, audio, theme/recipe gallery, opt-in analytics and docs.

---

## 7. Decisions

### Resolved

| Decision | Outcome |
|---|---|
| License | **MIT** — [LICENSE](../LICENSE) |
| Repo | **https://github.com/tasenjo80/ArtWrapped** |
| Site hosting | GitHub Pages project subpath: `https://tasenjo80.github.io/ArtWrapped/`; custom domain available, not required for update checks |
| Demo art | **Generated placeholders for now**; revisit curated art before v1.0 |
| Windows signing | **Unsigned beta**; document the SmartScreen warning |
| Platforms | Windows-first |
| App shell | Electron |

### Still open

1. **Beta network posture:** v0.1–v0.3 are offline-only. v0.4 adds opt-out update checks after a privacy choice; analytics is shelved for v1.0 and will be opt-in.
2. **Beta testers:** identify 3–5 artists with real, messy folders.
3. **Telemetry backend:** choose Cloudflare D1 or R2 before v1.0; options are in the v0.4 plan.
4. **Custom domain:** available through Cloudflare; not needed for v0.4 updates. Confirm only if the site or future telemetry should move to it.
5. **macOS timing:** pull a Mac packaging spike forward after the Windows beta? Artists are heavily represented on Mac; iPad is a separate decision.

---

## 8. Beta success criteria

- 5 artists scan a real folder without help.
- ≥ 80% of files get a dated bucket with an explainable source (current demo target; real libraries may vary).
- Every wrong date can be corrected in under 30 seconds.
- A first show is reached in under 5 minutes from install.
- At least 3 testers finish a show and say they would use it again.
- No critical crashes or data-risk bugs; app remains read-only.
- Demo site plays start-to-finish on desktop and mobile browsers.

---

## 9. After the beta: feature brainstorm gate

Do not build these yet. Bring them to testers and rank them after v0.2:

- Style evolution: January vs. December, year-over-year.
- Streaks, drawing calendar/heatmap, longest session, most productive day.
- Artist archetypes from work patterns.
- Shareable Wrapped cards / short video export.
- Medium/palette detection and color evolution.
- Multi-year "career wrapped".
- Favourites-driven "best of" show.
- Gallery mode outside the Wrapped flow.
- Theme/recipe gallery and community sharing.
- Plugin API and headless CLI renderer.
- Browser "preview your own folder" via File System Access API.

See [FEATURE-IDEAS.md](./FEATURE-IDEAS.md) for the full list with effort and tangibility.

The likely first candidates are the ones that reuse existing metadata and strengthen the core narrative: style evolution, streaks/calendar, and deeper year-over-year compare.

---

## 10. Explicitly out of scope for now

- Accounts, cloud sync, social feeds.
- AI style/medium/subject analysis.
- Auto-download/install of updates.
- Runtime plugins.
- macOS/Linux packaging before the post-beta platform spike.
- A full video editor (basic MP4 export is Phase 5b).
- Multiple simultaneous library roots in the UI (schema supports it; prioritize later).
