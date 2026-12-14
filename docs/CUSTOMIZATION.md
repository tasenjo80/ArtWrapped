# Customisation Reference

Everything in ArtWrapped is driven by one versioned config. The UI edits it; you can also edit the JSON by hand or share partial configs as **recipes**.

> **Current note:** the settings surface exposes the active config keys (Library, Photos, Dating, Show, Scenes, Copy, Playback, Look, Privacy and Advanced JSON), including per-root sketchbook overrides. Audio has no client yet. Profile import/export covers config plus date overrides, but network choices stay local to the machine.

See [PLAN.md](../PLAN.md) for the product plan.

---

## 1. Where config lives

| Location | Purpose |
|---|---|
| App data (`%APPDATA%\ArtWrapped\artwrap.json`) | Default config location |
| Portable mode (next to the app or chosen folder) | Config, index, and thumbnails travel with you |
| `<library>/.artwrap.json` | Optional per-library config, useful for committing a setup to a repo |
| Imported recipe | Partial config + theme, shareable as one file |
| URL params (demo only) | Temporary overrides, shareable links |

**Precedence, low → high:** defaults → built-in preset → imported recipe → app config → per-root overrides → CLI/URL params.

Merge rules: deep merge; arrays replace; `null` removes a key. Invalid values never crash the app — the last valid config stays active and the error includes the JSON path.

---

## 2. Full example

```jsonc
{
  "$schema": "https://artwrapped.example/schema/artwrap.schema.json",
  "version": 1,

  "library": {
    "roots": [
      { "path": "D:/Art/2023", "label": "2023" },
      {
        "path": "D:/Art/Sketchbook Photos",
        "label": "Sketchbook",
        "photos": { "sketchbook": "capture-date" }
      }
    ],
    "include": ["**/*.{jpg,jpeg,png,webp,avif,gif,tif,tiff}"],
    "exclude": ["**/reference/**", "**/wip/**", "**/*.psd"],
    "recursive": true,
    "followSymlinks": false,
    "minLongEdge": 200,
    "maxFileMB": 200,
    "includeHidden": false,
    "duplicates": "best",          // best | all | first
    "screenshots": "include",      // include | exclude | auto
    "portableData": false
  },

  "photos": {
    "sketchbook": "capture-date",  // exclude | include | capture-date
    "detectCamera": true,
    "folderHints": ["sketchbook", "sketch book", "photos of art", "scans"],
    "includeInStats": true
  },

  "dating": {
    "priority": ["exif", "xmp", "filename", "folder", "birthtime", "mtime"],
    "minConfidence": 0.5,
    "unknown": "show",             // show | hide | separate-chapter
    "timezone": "local",           // local | exif-offset | fixed
    "fixedTimezone": null,
    "creativeYearStartMonth": 1,   // 1–12; e.g. 9 for a September "art year"
    "filenamePatterns": ["(\\d{4})-(\\d{2})-(\\d{2})", "IMG_(\\d{8})"],
    "folderPatterns": ["(\\d{4})/(\\d{2})"],
    "allowFutureDates": false
  },

  "show": {
    "year": "latest",              // latest | 2023 | all
    "chapters": "month",           // month | quarter | season | none | custom
    "customChapters": [],
    "maxPieces": 80,               // 0 = no cap
    "sampling": "proportional",    // proportional | even | random | first
    "seed": "auto",                // auto | integer
    "order": "chronological",      // chronological | shuffle
    "includeUndated": false,
    "includeCaptured": true
  },

  "scenes": {
    "intro": true,
    "chapter": true,
    "stats": [
      "totalPieces", "drawingDays", "busiestMonth", "busiestDay",
      "medianGap", "longestBreak", "canvasShape", "formatMix", "firstLast"
    ],
    "compare": true,
    "outro": true
  },

  "copy": {
    "artistName": "",
    "showTitle": "My {{year}} in art",
    "intro": "{{count}} pieces. {{drawingDays}} drawing days. Here's the year.",
    "outro": "See you next year.",
    "statLabels": {},
    "locale": "en",
    "dateFormat": "MMM d"
  },

  "playback": {
    "artSeconds": 4.5,
    "statSeconds": 3.5,
    "chapterSeconds": 2.5,
    "introSeconds": 4,
    "outroSeconds": 5,
    "transition": "fade",          // fade | cut | slide | zoom
    "kenBurns": 0.35,              // 0 = off
    "speedOptions": [0.5, 1, 1.5],
    "loop": false,
    "autoplay": true,
    "showControls": true,
    "progress": "dots",            // dots | bar | none
    "preload": 2,
    "reducedMotion": "auto"        // auto | on | off
  },

  "theme": "studio-day",           // default; studio-day | gallery-paper | night-studio (old IDs alias)

  "network": {
    "offlineMode": false,          // hard-disables update checks
    "checkForUpdates": true,       // opt-out; GitHub Releases API
    "updateChannel": "stable",
    "telemetry": false,            // reserved; analytics deferred to v1.0
    "telemetryEndpoint": null      // reserved for forks/self-hosting
  },

  "audio": {
    "file": null,
    "volume": 0.7,
    "fadeSeconds": 1.5,
    "muteDefault": false
  }
}
```

---

## 3. Settings groups

### Library & scan

| Key | Values | Default | Notes |
|---|---|---|---|
| `roots[]` | path + optional label/overrides | — | Multiple libraries supported |
| `include[]` | globs | common image types | Selects which files are scanned |
| `exclude[]` | globs | `**/reference/**`, `**/wip/**` | |
| `recursive` | bool | `true` | |
| `followSymlinks` | bool | `false` | Avoid loops |
| `minLongEdge` | px | `200` | Skip icons/thumbnails |
| `maxFileMB` | number | `200` | |
| `includeHidden` | bool | `false` | |
| `duplicates` | `best` / `all` / `first` | `best` | Which copy to keep |
| `screenshots` | `include` / `exclude` / `auto` | `include` | `auto` excludes named screenshots that are also screen-shaped (16:9/16:10/phone), not every match |
| `portableData` | bool | `false` | Index + thumbs beside the app |

### Photos & captures

| Key | Values | Default | Notes |
|---|---|---|---|
| `sketchbook` | `exclude` / `include` / `capture-date` | `capture-date` | `capture-date` trusts camera/scanner EXIF; `include` includes the file but uses file dates (name/folder/times) and demotes capture metadata; `exclude` skips captures |
| `detectCamera` | bool | `true` | EXIF make/model, scanner tags |
| `folderHints[]` | strings | see example | Suggest capture policy for matching folders |
| `includeInStats` | bool | `true` | Count captured works in totals |

Per-root override shape:

```jsonc
{ "path": "D:/Art/Sketchbook Photos", "photos": { "sketchbook": "capture-date" } }
```

### Dating

| Key | Values | Default | Notes |
|---|---|---|---|
| `priority[]` | `exif`, `xmp`, `filename`, `folder`, `birthtime`, `mtime` | see example | Reorder to change trust |
| `minConfidence` | 0–1 | `0.5` | Below this → undated |
| `unknown` | `show` / `hide` / `separate-chapter` | `show` | How undated pieces appear |
| `timezone` | `local` / `exif-offset` / `fixed` | `local` | Which calendar day a piece belongs to |
| `fixedTimezone` | IANA name | `null` | Used when `timezone: "fixed"` |
| `creativeYearStartMonth` | 1–12 | `1` | Shift the year boundary |
| `filenamePatterns[]` | regex | built-ins | Extra explicit-date patterns |
| `folderPatterns[]` | regex | built-ins | |
| `allowFutureDates` | bool | `false` | |

Manual overrides are stored per piece in the database and beat all of the above.

Copy handling: when creation time is later than modified time, creation is treated as the copy date and modified time is promoted (0.62). Year-only folders give a weak fallback (0.52). Shared creation days are flagged as possible bulk copies.

### Selection & show

| Key | Values | Default |
|---|---|---|
| `year` | `latest` / year / `all` | `latest` |
| `chapters` | `month` / `quarter` / `season` / `none` / `custom` | `month` |
| `maxPieces` | number (`0` = all) | `80` |
| `sampling` | `proportional` / `even` / `random` / `first` | `proportional` |
| `seed` | `auto` / integer | `auto` |
| `order` | `chronological` / `shuffle` | `chronological` |
| `includeUndated` | bool | `false` |
| `includeCaptured` | bool | `true` |

### Narrative & copy

- Scene toggles for intro, chapters, stats, compare, outro.
- `scenes.stats[]` selects which stat cards appear.
- `copy.*` supports templates: `{{year}}`, `{{count}}`, `{{drawingDays}}`, `{{busiestMonth}}`, `{{artist}}`.
- `copy.statLabels` overrides individual stat headings.
- Locale and date format control number/date rendering.

### Playback

| Key | Range | Default |
|---|---|---|
| `artSeconds` | 1–30 | `4.5` |
| `statSeconds` / `chapterSeconds` / `introSeconds` / `outroSeconds` | 1–30 | `3.5` / `2.5` / `4` / `5` |
| `transition` | `fade` / `cut` / `slide` / `zoom` | `fade` |
| `kenBurns` | 0–1 | `0.35` |
| `speedOptions[]` | multipliers | `[0.5, 1, 1.5]` |
| `loop` / `autoplay` / `showControls` | bool | `false` / `true` / `true` |
| `progress` | `dots` / `bar` / `none` | `dots` |
| `preload` | 1–5 | `2` |
| `reducedMotion` | `auto` / `on` / `off` | `auto` |

### Theme

A theme is JSON, resolved to CSS variables.

```jsonc
{
  "name": "Studio Day",
  "colors": {
    "bg": "#ecece4",
    "surface": "#f8f8f3",
    "fg": "#1d1d19",
    "muted": "#5f5a51",
    "accent": "#cf3f2e"
  },
  "fonts": {
    "display": "Bricolage Grotesque Variable",
    "body": "Instrument Sans Variable",
    "mono": "DM Mono"
  },
  "backdrop": { "mode": "solid", "blur": 64, "dim": 0.62 },
  "artwork": { "fit": "contain", "radius": 14, "shadow": 0.14 },
  "effects": { "grain": 0.04, "vignette": 0.04 },
  "progress": "dots"
}
```

| Key | Values | Notes |
|---|---|---|
| `backdrop.mode` | `blur` / `solid` / `gradient` / `none` | Artwork-derived color when available |
| `artwork.fit` | `contain` / `cover` | `contain` is the default so art is never cropped |
| `fonts.mono` | font family | Dates, source labels and metadata |

Themes ship bundled, can be imported from a file, or embedded inline. Nothing in a theme executes as code.

Built-ins: **Studio Day** (default), Gallery Paper, Night Studio. Old IDs (`playdate`, `paper`, `gallery-dark`) resolve to these as aliases. Theme data currently uses the core schema fields (`colors`, `fonts`, `backdrop`, `artwork`, `effects`, `progress`); `paletteMode` and `customCss` are planned extensions.

### Audio

`file` (local path), `volume` (0–1), `fadeSeconds`, `muteDefault`. No streaming, no bundled licensed music by default.

### Privacy & network

| Key | Values | Default | Notes |
|---|---|---|---|
| `offlineMode` | bool | `false` | Master switch: disables update checks entirely |
| `checkForUpdates` | bool | `true` | Opt-out; queries the GitHub Releases API, never auto-installs |
| `updateChannel` | `stable` / `beta` | `stable` | Stable uses the latest release; beta includes prereleases |
| `telemetry` | bool | `false` | Reserved; analytics is deferred to v1.0 and is not built in v0.4 |
| `telemetryEndpoint` | URL / `null` | `null` | Reserved for a future opt-in collector |
| `telemetryInstallId` | UUID | auto | Not created in v0.4; a v1.0 opt-in concern |

- v0.4 offers the update choice in the setup wizard (or a one-time sheet for existing libraries). Nothing is requested before that choice.
- Analytics is **not built** in v0.4. It is parked for v1.0, where it will be opt-in, allowlisted and collector-backed.
- `offlineMode` stops update checks immediately and the app stays fully usable.
- Settings → Privacy → Network activity shows every update endpoint and response summary.
- Full field-by-field breakdown: [PRIVACY.md](./PRIVACY.md).

---

## 4. Recipes

A recipe bundles a partial config with a theme:

```jsonc
{
  "name": "Night Owl",
  "description": "Dark, slow, quarter chapters.",
  "extends": "gallery-paper",
  "config": {
    "show": { "chapters": "quarter", "maxPieces": 60 },
    "playback": { "artSeconds": 6, "kenBurns": 0.6 }
  },
  "theme": { "colors": { "accent": "#7aa2ff" } }
}
```

- Import: choose **merge** (apply on top of current) or **replace** (start from defaults).
- Recipes are validated; unknown keys warn, invalid ranges fail with a path.
- Recipes are pure data, safe to share and commit. A curated gallery can live on the site later.

---

## 5. Demo URL params

The browser demo accepts the same keys flattened, plus `demo` controls:

```
/demo?theme=gallery-paper&chapters=quarter&artSeconds=6&sketchbook=capture-date&seed=42
```

Params are applied last, never persisted, and produce a shareable link.

---

## 6. Schema and migrations

- Config has a `version` and migrates forward on load.
- The JSON Schema is generated from the Zod definitions with `npm run schema` and committed at [docs/schema/config.schema.json](schema/config.schema.json). Point an editor at that file (or copy its `$id`) for autocomplete.
- Unknown keys are dropped by validation rather than rejected, so forward-compatible recipes still load.

### Profiles

**Settings ? Advanced** exports three JSON shapes:

- **Profile** (`kind: "artwrapped-profile"`, version 1): config plus every date override, keyed by `root/relativePath`.
- **Config only**: the full config, with `$schema` pointing at the generated schema.
- **Overrides only** (`kind: "artwrapped-overrides"`, version 1): just the override map.

Import accepts a full profile, validates it with Zod, shows a summary (artist, theme, folders, override count) and warns about missing roots before replacing config and overrides. Missing folders stay in the config so they can be relocated later. **Network choices are not imported**; the local machine keeps its own update/offline settings.
