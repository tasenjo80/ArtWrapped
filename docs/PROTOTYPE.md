# Prototype Notes

Status: **vertical slice working** (2026-12-10)

Run it:

```powershell
npm install
npm run fixtures   # regenerate the demo library (already committed)
npm run dev
```

Then choose `fixtures/demo-art` in the app. The first scan is quick because the demo has ~35 images.

Checks:

```powershell
npm run typecheck
npm test
npm run build
npm run smoke      # builds, launches Electron, plays through the demo, saves screenshots
```

The smoke screenshots go to `%TEMP%\artwrapped-smoke` by default (override with `ARTWRAPPED_SMOKE_DIR`).

---

## What the prototype does

- **Electron + React** app (electron-vite), with a sandboxed preload and a typed IPC bridge.
- **Folder picker** and recursive scan of `jpg/jpeg/png/webp/avif/gif/tif/tiff/bmp`.
- **Metadata dating** with candidates and confidence:
  - EXIF `DateTimeOriginal`, `CreateDate`
  - XMP `DateCreated`
  - filename patterns (`YYYY-MM-DD`, `YYYYMMDD`)
  - year/month folders
  - birthtime and mtime, with copy detection
  - rejects future and pre-1990 dates; undated bucket otherwise
- **Sketchbook setting** (`capture-date` / `include` / `exclude`), camera/scanner detection, per-root override in config, `dateKind` of `made` / `captured` / `scanned`.
- **Dedupe** by exact content hash, keeping the best copy; perceptual hashes are stored for later.
- **Thumbnails** (1600 px WebP) and a JSON index in the app data directory.
- **Year picker**, chapter grouping, max-piece sampling, deterministic seed, and stat generation.
- **Player**: intro, month chapters, art, stat cards, first/last compare, outro; Ken Burns, crossfades, keyboard controls, fullscreen, speed, pause.
- **Two themes** (Gallery Dark, Paper) switchable from the library.
- **Config persistence** with a Zod-validated JSON file; a handful of controls are exposed in the UI.
- **Read-only library view** that shows the chosen date, source badge, confidence, captured status, exclusions and duplicates.
- **Demo library** with EXIF, filename, folder, birthtime, camera, copy, duplicate, undated, and tiny-file cases, plus a `manifest.json` of expected results used by the scanner integration test.

## Demo library expectations

`fixtures/demo-art/manifest.json` is the source of truth. In short:

- 35 indexed files: 32 dated, 2 undated, 1 exact duplicate (excluded).
- 4 camera photos in `Sketchbook Photos/` marked as captured.
- 1 file dated only by filename, 3 by folder, 1 by filesystem birthtime.
- 1 file copied in 2026 but dated 2024 by EXIF.
- 1 tiny file skipped by the minimum-size rule.
- Years: 2024, 2025, 2026. The default show uses 2026.

## Deliberate prototype shortcuts

These are known and should be addressed before a public release:

| Shortcut | Why | Next step |
|---|---|---|
| **JSON index cache** instead of SQLite | No native-module rebuild friction while proving the scanner/player | Move behind a store interface and swap in `better-sqlite3` |
| **Full rescan every time** | Simplicity; thumbnails are reused by hash | Incremental rescan keyed on path + size + mtime |
| **npm workspaces** instead of pnpm | Environment has no pnpm/corepack | Switch if desired; layout is unchanged |
| **No site/demo package yet** | Focused on the auto-slideshow slice | Scaffold `apps/site` with the shared player next |
| **No telemetry/update clients** | Not needed to validate the show | Implement the opt-out clients and privacy page later; config keys already exist |
| **No manual date editing** | Read-only review first | Add a date editor and "hide from show" action |
| **One library root** in the UI | Multiple roots are in the config schema but the UI uses the first | Add root management UI |
| **Screenshots only configurable via JSON** | Keep the first UI small | Expose in settings |
| **`scenes.intro/chapter/outro`, `playback.loop` just wired up** | Testing foundation | Add UI toggles and tests |
| **Audio, custom CSS, recipes, extra themes** | Not core to the first look | Build after the demo/site |
| **Creative-year offset, custom date patterns, timezone overrides** | Schema exists, scanner does not apply them yet | Implement after date review UI |

## Architecture as built

```
apps/app/
  src/main/index.ts      Electron lifecycle, IPC, protocol, config/index persistence
  src/main/scanner.ts    filesystem scan, EXIF, dates, thumbnails, dedupe
  src/main/scanner.test.ts
  src/preload/index.ts   contextBridge API
  src/renderer/          React library + player host
  src/shared/ipc.ts      shared API types
packages/core/           pure dates, capture, stats, story engine + tests
packages/config/         Zod schema, defaults, themes, merge
packages/player/         shared React player + CSS
fixtures/demo-art/       generated demo library and manifest
scripts/                 demo generator, timestamp helper, Playwright smoke
```

The renderer never touches the filesystem directly. Images are served through a custom `artwrapped://` protocol backed by the index, and every path is checked to be inside the scanned root.

## Next development step

See [ROADMAP.md](./ROADMAP.md). The immediate sprint is the public demo site: extract the scanner into a shared Node package, generate a static demo bundle from the fixtures, scaffold `apps/site` with the shared player, add the playground/URL state, and deploy to GitHub Pages.

After that: date review + overrides, then packaging for the v0.1 Windows beta.
