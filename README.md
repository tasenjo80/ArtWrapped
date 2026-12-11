# ArtWrapped

A local-first "Spotify Wrapped" for artists. Point it at a folder of drawings, and it reads the dates already inside your files to play a cinematic year-in-review — your art in chronological order, with chapters, stats, and a first-vs-last finale.

**Status:** working vertical-slice prototype. Folder scan → metadata dating → generated show → player, with a generated demo library.

**Repo:** [github.com/tasenjo80/ArtWrapped](https://github.com/tasenjo80/ArtWrapped) · **Demo site:** coming in the next sprint · **License:** MIT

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
npm test           # date, stats, story, config and scanner tests
npm run typecheck
npm run build
npm run smoke      # builds + launches Electron + plays through the demo
```

## Screenshots

![ArtWrapped library](docs/screenshots/library.png)

| | |
|---|---|
| ![Intro](docs/screenshots/player-intro.png) | ![Stat](docs/screenshots/player-stat.png) |
| ![Compare](docs/screenshots/player-compare.png) | ![Outro](docs/screenshots/player-outro.png) |

## What works

- **Real folder scanning** with EXIF, XMP, filename, folder, birthtime and mtime date candidates — each with a source and confidence.
- **Sketchbook photo setting** (`capture-date` / `include` / `exclude`), camera detection and a per-folder override in config.
- **Copy detection** (old explicit date, recent filesystem time) and **exact duplicate removal**.
- **Year timeline** with month chapters, deterministic sampling, stat cards, and a first-vs-last comparison.
- **Player** with Ken Burns, crossfades, keyboard controls, fullscreen, speed, progress, pause/replay.
- **Two themes** (Gallery Dark, Paper), live-switchable from the library.
- **Read-only date review** — every card shows where its date came from and how confident it is.
- **Generated demo library** covering EXIF, filename, folder, birthtime, camera, copy, duplicate, undated and tiny-file cases.

## Read

- [PLAN.md](./PLAN.md) — product and technical plan
- [docs/ROADMAP.md](./docs/ROADMAP.md) — next steps from prototype to v1.0
- [docs/PROTOTYPE.md](./docs/PROTOTYPE.md) — what is built, run instructions, known shortcuts
- [docs/CUSTOMIZATION.md](./docs/CUSTOMIZATION.md) — settings, themes, recipes, full example config
- [docs/PRIVACY.md](./docs/PRIVACY.md) — the intended update/telemetry policy (clients not built yet)

## Stack

Electron + React + Vite + TypeScript · npm workspaces · `exifr` · `sharp` · Zod config · Vitest · Playwright Electron smoke test.

## Principles

- Local-first; read-only; fully usable offline.
- Honest metadata — uncertainty is shown, never hidden.
- Customisable by design — simple defaults, deep JSON next.
- Transparent network use — the only planned network features are opt-out update checks and anonymous telemetry.
- Open source under the MIT license, with shareable themes and recipes as data, not code.
