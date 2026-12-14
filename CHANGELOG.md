# Changelog

## 0.3.0 — 2026-12-14

Real libraries and settings.

### Library and performance

- Add the v0.3 real-libraries plan and a synthetic library benchmark harness.
- Add the SQLite library store (`node:sqlite`) with schema migrations, legacy `index.json` import, override mirroring and a legacy migration smoke test.
- Add incremental multi-root scanning with a stat fast path, content-hash verification, soft-deleted files, scan runs and per-root photo policy.
- Move scans into an Electron utility process with throttled progress and cancel.
- Generate 480 px library thumbnails and on-demand 2000 px previews; migrate legacy thumbs and trim the preview cache.
- Final 2k scan: 18.9 s cold / 255 ms warm; 5k: 50.0 s cold / 638 ms warm.
- Move the renderer to snapshot + paginated store queries with TanStack Query and a virtualized grid.
- Date review now loads detail on demand and queries bulk-copy groups; show building moved to the main process.
- Migrate v0.2 `index.json` and overrides without loss, archive the legacy index, and upgrade 1600 px thumbnails to 480 px thumbs plus previews on the first rescan.

### Settings
- Add a full settings surface: library roots with per-root sketchbook policy, photos, dating priority, show, scenes, copy, playback, look and advanced JSON.
- Validate every settings save with Zod, classify whether a re-scan is needed, and support reset to defaults.
- Add profile import/export for config plus date overrides, with a summary dialog and missing-root warnings, plus config-only and overrides-only exports.
- Generate and publish the config JSON Schema with `npm run schema`.

## 0.2.0 — 2026-12-12

Studio Annual visual refresh. Same local-first beta, new surface.

### Visual
- Studio Annual system across app, player and site: Bricolage Grotesque / Instrument Sans / DM Mono, cool archival paper, print inks and editorial composition.
- Renamed themes to Studio Day, Gallery Paper and Night Studio; old IDs remain as aliases.
- Removed AI-design tells from the visual system: tracked all-caps eyebrows, middot meta strings, pill-badge heroes, tape/sticker chrome, ambient gradient blobs, glass headers and hard shadows on every card.
- New printed-cover hero, projector-screen demo stage and three-up theme swatch book on the site.
- Updated app icon, docs and screenshots.

### App
- Allow hiding or favouriting an undated piece without forcing a date override.

## 0.1.0 — 2026-12-11

First Windows beta.

### App
- Folder scanning with EXIF, XMP, filename, folder, birthtime and mtime date candidates.
- Date review: edit date, precision and kind; hide, favourite and clear overrides.
- Durable overrides stored separately and re-applied after rescans.
- Bulk copy repair by modified time.
- Copy-aware dating: creation-after-modification trusts the modified date.
- Sketchbook-photo policy: capture date, file dates, or exclude.
- Year timeline with chapters, stats, first-vs-last compare and a deterministic player.
- Playdate, Gallery Dark and Paper themes.
- Offline-only build: no telemetry or update client.
- Windows NSIS installer + portable EXE (unsigned).

### Site
- Static demo using the shared player and generated library.
- Playground for year, chapters, length, sketchbook policy and theme.
- Shareable URL state.
- Download links to the latest GitHub Release.

### Demo data
- 37 indexed pieces covering EXIF, filename, folder, birthtime, camera, renamed capture, copied file, duplicate, undated and tiny-file cases.
