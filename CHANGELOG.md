# Changelog

## Unreleased

- Studio Annual visual overhaul: Bricolage Grotesque / Instrument Sans / DM Mono, subtle paper system, editorial app/site surfaces.
- Renamed themes to Studio Day, Gallery Paper and Night Studio; old IDs remain as aliases.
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
- Windows NSIS installer + portable ZIP (unsigned).

### Site
- Static demo using the shared player and generated library.
- Playground for year, chapters, length, sketchbook policy and theme.
- Shareable URL state.
- Download links to the latest GitHub Release.

### Demo data
- 37 indexed pieces covering EXIF, filename, folder, birthtime, camera, renamed capture, copied file, duplicate, undated and tiny-file cases.
