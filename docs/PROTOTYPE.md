# Prototype Notes

Status: **v0.2.0 Studio Annual shipped** (2026-12-12)

- Demo: https://tasenjo80.github.io/ArtWrapped/
- App source: https://github.com/tasenjo80/ArtWrapped

Run the app:

```powershell
npm install
npm run fixtures   # regenerate the demo library (already committed)
npm run dev
```

Run the demo site:

```powershell
npm run dev:site   # http://localhost:5173
```

Build/preview checks:

```powershell
npm run typecheck
npm test
npm run build
npm run build:site
npm run smoke        # Electron app, plays through the demo
npm run site:smoke   # builds site, previews it, tests playground + player
```

---

## What the prototype does

- **Electron + React** app (electron-vite), with a sandboxed preload and a typed IPC bridge.
- **Folder picker** and recursive scan of `jpg/jpeg/png/webp/avif/gif/tif/tiff/bmp`, with user `include`/`exclude` globs and configurable screenshot handling (`include` / `exclude` / screen-shaped `auto`).
- **Metadata dating** with candidates and confidence:
  - EXIF `DateTimeOriginal`, `CreateDate`
  - XMP `DateCreated`
  - filename patterns (`YYYY-MM-DD`, `YYYYMMDD`)
  - year/month folders and year-only fallback
  - birthtime and mtime, with copy detection
  - creation-after-modification → modified time wins; shared creation days flagged as possible bulk copies
  - rejects future and pre-1990 dates; undated bucket otherwise
- **Sketchbook setting** (`capture-date` / `include, use file dates` / `exclude`), camera/scanner detection, per-root override in config, `dateKind` of `made` / `captured` / `scanned`.
- **Dedupe** by exact content hash, keeping the best copy; perceptual hashes are stored for later.
- **Concurrent scan** (6 files at a time) with one read per file for metadata, hashes and thumbnails.
- **Thumbnails** (1600 px WebP) and a JSON index in the app data directory.
- **Year picker**, chapter grouping, max-piece sampling, deterministic seed, and stat generation.
- **Player**: intro, month chapters, art, stat cards, first/last compare, outro; Ken Burns, crossfades, keyboard controls, fullscreen, speed, pause.
- **Three themes** (Studio Day default, Gallery Paper, Night Studio) switchable from the library. Old IDs are aliases.
- **Config persistence** with a Zod-validated JSON file; a handful of controls are exposed in the UI.
- **Date review** — inspect candidates, edit date/precision/kind, hide, favourite, and clear overrides.
- **Durable overrides** — stored separately in `overrides.json`, keyed by root + relative path, and re-applied after every rescan.
- **Bulk copy repair** — detects shared creation days and can spread a group by modified time.
- **Library view** with source badges, confidence, captured status, exclusions, hidden and favourite markers.
- **Demo library** with EXIF, filename, folder, birthtime, camera (including a renamed camera file), mtime-copy, duplicate, undated, and tiny-file cases, plus a `manifest.json` of expected results used by the scanner integration test.

## Demo library expectations

`fixtures/demo-art/manifest.json` is the source of truth. In short:

- 37 indexed files: 36 included (34 dated, 2 undated) and 1 exact duplicate (excluded).
- 5 camera photos in `Sketchbook Photos/` marked as captured.
- 1 copied file with a fresh creation time but old modified time (`recent-copy.png`) dated by modified time.
- 1 renamed camera photo to demonstrate the `include` vs `capture-date` policy.
- 1 file dated only by filename, 3 by folder, 1 by filesystem birthtime.
- 1 EXIF copy from 2024 with recent filesystem times.
- 1 tiny file skipped by the minimum-size rule.
- Years: 2024, 2025, 2026. The default show uses 2026.

## Deliberate prototype shortcuts

These are known and should be addressed before a public release:

| Shortcut | Why | Next step |
|---|---|---|
| **SQLite store + JSON fallback** | Store exists; renderer still uses the in-memory index | Move renderer to paginated store queries |
| **Full library sent to the renderer** | Simpler while the library is small | Paginate in Phase 4 |
| **Scan isolation** | Scanner still runs in the main process | Move to a utility process in Phase 3 |
| **npm workspaces** instead of pnpm | Environment has no pnpm/corepack | Switch if desired; layout is unchanged |
| **No telemetry/update clients** | Not needed to validate the show; telemetry defaults to off in the prototype | Implement the opt-out clients and privacy page later; the config gating exists |
| **Screenshots only configurable via JSON** | Keep the first UI small | Expose in settings |
| **`scenes.intro/chapter/outro`, `playback.loop` just wired up** | Testing foundation | Add UI toggles and tests |
| **Audio, custom CSS, recipes, extra themes** | Not core to the first look | Build after the v0.2 beta |
| **Creative-year offset, custom date patterns, timezone overrides** | Schema exists, scanner does not apply them yet | Implement after date review UI |

## Architecture as built

```
apps/app/
  src/main/index.ts      Electron lifecycle, IPC, protocol, config/store persistence
  src/main/scan-worker.ts utility-process scanner
  src/preload/index.ts   contextBridge API
  src/renderer/          React library + player host
  src/shared/ipc.ts      shared API types
apps/site/
  src/App.tsx            marketing page + interactive demo
  src/demo.ts            static demo bundle loader/types
  public/demo/           generated demo assets (gitignored)
packages/scanner/        filesystem scan, EXIF, dates, thumbnails, dedupe + tests
packages/store/          SQLite schema, migrations, legacy index import + tests
packages/core/           pure dates, capture, stats, story engine + tests
packages/config/         Zod schema, defaults, themes, merge
packages/player/         shared React player + CSS
fixtures/demo-art/       generated demo library and manifest
scripts/                 demo generator, demo bundle, smoke tests
```

The renderer never touches the filesystem directly. Images are served through a custom `artwrapped://` protocol backed by the index, and every path is checked to be inside the scanned root.

## Next development step

v0.2.0 is packaged and the demo is live. Follow [ROADMAP.md](./ROADMAP.md):

- v0.3.0: real libraries (SQLite, incremental multi-root scan, utility-process scanner) — [REAL-LIBRARIES.md](./REAL-LIBRARIES.md).
- Phase 4: paginated/virtualized renderer queries — [PHASE-4-RENDERER.md](./PHASE-4-RENDERER.md).
- v0.3.1: full settings, import/export and JSON Schema.
- Share cards remain deferred until the data layer is stable.
- v0.4: onboarding, opt-out update checks and telemetry.
- v1.0: accessibility, audio, docs, macOS spike.
