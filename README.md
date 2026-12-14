# ArtWrapped

A local-first "Spotify Wrapped" for artists. Point it at a folder of drawings, and it reads the dates already inside your files to play a cinematic year-in-review — your art in chronological order, with chapters, stats, and a first-vs-last finale.

**Status:** Windows beta **v0.4.0**. Folder scan → metadata dating → generated show → player, with date review, overrides, the Studio Annual visual system, a SQLite-backed library, paginated browsing, full settings, profile import/export, a four-step setup and opt-out update checks.

**Repo:** [github.com/tasenjo80/ArtWrapped](https://github.com/tasenjo80/ArtWrapped) · **Demo:** [tasenjo80.github.io/ArtWrapped](https://tasenjo80.github.io/ArtWrapped/) · **Download:** [latest Windows release](https://github.com/tasenjo80/ArtWrapped/releases/latest) · **License:** MIT

## Download

Windows **v0.4.0** is an unsigned beta: installer and portable EXE are on the [latest release](https://github.com/tasenjo80/ArtWrapped/releases/latest). Windows SmartScreen will warn; choose **More info → Run anyway** if you trust the source. No account and no usage data. The only optional network call checks GitHub Releases after you choose; with updates off or offline mode the app makes no requests. Existing v0.2/v0.3 libraries and date overrides migrate automatically.

## Run it

```powershell
git clone https://github.com/tasenjo80/ArtWrapped.git
cd ArtWrapped
npm install
npm run dev
```

In the app, choose `fixtures/demo-art` to try the generated demo library. Or point it at your own art folder.

```powershell
npm run fixtures   # regenerate the demo library and its manifest
npm run dev:site   # demo site at http://localhost:5173
npm test           # date, stats, story, config and scanner tests
npm run typecheck
npm run build      # Electron app
npm run package    # Windows installer + portable EXE
npm run build:site # static demo site
npm run smoke      # builds + launches Electron + plays through the demo
npm run smoke:onboarding # fresh install wizard end to end
npm run smoke:network    # local GitHub mock: zero requests off, one update check on
npm run smoke:legacy # builds a v0.2 data dir, migrates it, upgrades thumbs and verifies the DB
npm run site:smoke # builds the site, previews it, tests demo interactions
npm run benchmark:library -- --counts 500,2000  # synthetic scan benchmark
npm run benchmark:library -- --counts 2000 --engine incremental  # store-backed scanner
npm run schema     # regenerate docs/schema/config.schema.json
```

## Screenshots

[![ArtWrapped demo site](docs/screenshots/site-hero.png)](https://tasenjo80.github.io/ArtWrapped/)

The show inside the app:

| | |
|---|---|
| ![Intro](docs/screenshots/player-intro.png) | ![Stat](docs/screenshots/player-stat.png) |
| ![Compare](docs/screenshots/player-compare.png) | ![Outro](docs/screenshots/player-outro.png) |

Date review:

![Date review](docs/screenshots/date-review.png)

Settings:

![Settings](docs/screenshots/settings.png)

Setup and privacy:

| | |
|---|---|
| ![Setup](docs/screenshots/onboarding.png) | ![Privacy](docs/screenshots/settings-privacy.png) |

The library:

![ArtWrapped library](docs/screenshots/library.png)

## What works

**App**
- **Real folder scanning** with EXIF, XMP, filename, folder, birthtime and mtime date candidates — each with a source and confidence.
- **Copy-aware dating** — when creation time is later than modified time, the modified date wins; shared creation days are flagged as possible bulk copies.
- **Date review and overrides** — inspect every candidate, set day/month/year, mark hidden or favourite, and preserve overrides across rescans.
- **SQLite-backed library** with incremental rescans, utility-process scanning, 480 px thumbnails and on-demand previews.
- **v0.2 migration** — imports the old index and overrides, archives the JSON and upgrades legacy 1600 px thumbnails on the first rescan.
- **Paginated, virtualized library** — the renderer never receives the whole index; the show is built in the main process.
- **Full settings surface** — library, photos, dating priority, show, scenes, copy, playback, look, per-root sketchbook overrides and advanced JSON, with re-scan impact prompts.
- **Profile import/export** — config plus date overrides in one validated file; config-only and overrides-only exports; generated JSON Schema for editor autocomplete.
- **Four-step setup** — folder, sketchbook policy, theme/artist name and a privacy choice, with a one-time network sheet for existing libraries.
- **Opt-out update checks** — once a day against GitHub Releases, with manual check, stable/beta channel, a non-blocking notice and no silent installs.
- **Privacy panel** — offline mode, last check, update channel and a local log of the last 50 network requests.
- **Bulk copy repair** — detect pieces sharing a creation day and spread them by modified time.
- **Sketchbook photo setting** (`capture-date` / `include, use file dates` / `exclude`), camera detection and a per-folder override in config.
- **Copy detection** (old explicit date, recent filesystem time) and **exact duplicate removal**.
- **Year timeline** with month chapters, deterministic sampling, stat cards, and a first-vs-last comparison.
- **Player** with Ken Burns, crossfades, keyboard controls, fullscreen, speed, progress, pause/replay.
- **Studio Annual visual system** — cool archival paper, print inks, editorial type and a light-table library, shared by the app, player and demo site.
- **Three themes** (Studio Day default, Gallery Paper, Night Studio), live-switchable from the library. Old `playdate` / `paper` / `gallery-dark` IDs remain as aliases.
- **Generated demo library** covering EXIF, filename, folder, birthtime, camera (including a renamed camera file), mtime-copy, duplicate, undated and tiny-file cases.

**Demo site**
- The real player + story engine running on the generated library.
- Playground for year, chapters, length, sketchbook policy and theme.
- Shareable URL state (`?theme=gallery-paper&chapters=quarter&sketchbook=exclude`).
- Static hosting, no server, no analytics, no uploads.

## Read

- [PLAN.md](./PLAN.md) — product and technical plan
- [docs/ROADMAP.md](./docs/ROADMAP.md) — next steps from prototype to v1.0
- [docs/DESIGN-OVERHAUL.md](./docs/DESIGN-OVERHAUL.md) — research and plan for the total visual overhaul
- [docs/REAL-LIBRARIES.md](./docs/REAL-LIBRARIES.md) — v0.3 research and plan for SQLite, incremental scanning and settings
- [docs/V0.4-PRIVACY-ONBOARDING.md](./docs/V0.4-PRIVACY-ONBOARDING.md) — v0.4 onboarding, update checks and privacy plan
- [docs/PHASE-4-RENDERER.md](./docs/PHASE-4-RENDERER.md) — plan for paginated/virtualized renderer queries
- [docs/benchmarks/README.md](./docs/benchmarks/README.md) - v0.2 baseline and v0.3 incremental benchmark results and method
- [docs/FEATURE-IDEAS.md](./docs/FEATURE-IDEAS.md) — full idea list with status, effort and tangibility
- [docs/PROTOTYPE.md](./docs/PROTOTYPE.md) — what is built, run instructions, known shortcuts
- [docs/CUSTOMIZATION.md](./docs/CUSTOMIZATION.md) — settings, themes, recipes, full example config
- [docs/PRIVACY.md](./docs/PRIVACY.md) — the intended update/telemetry policy (clients not built yet)

## Stack

Electron + React + Vite + TypeScript · npm workspaces · `exifr` · `sharp` · SQLite via `node:sqlite` · TanStack Query/Virtual · Zod config · Vitest · Playwright (Electron + site smoke) · GitHub Pages.

## Principles

- Local-first; read-only; fully usable offline.
- Honest metadata — uncertainty is shown, never hidden.
- Customisable by design — simple defaults, deep JSON next.
- Transparent network use — the only planned network features are opt-out update checks and anonymous telemetry.
- Open source under the MIT license, with shareable themes and recipes as data, not code.
