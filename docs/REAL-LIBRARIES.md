# v0.3 — Real Libraries and Settings

Status: implemented · 2026-12-14

Goal: make a 2,000-piece library feel normal, a 5,000-piece library survivable, and every important setting reachable without hand-editing JSON. This release is still local-first and fully offline.

This plan covers **v0.3.0 (real libraries and settings)**. The settings work landed inside the same window as the storage and scanning work, so it ships in v0.3.0 rather than a separate v0.3.1.

---

## 1. Where we are

The v0.2 architecture is deliberately simple:

- `index.json` holds the entire library in memory and is rewritten after every scan.
- Every scan re-reads every file, recomputes every hash, every date candidate and every thumbnail.
- Scanning runs in the Electron main process with six async workers; CPU-heavy metadata parsing still competes with the UI.
- Thumbnails are one 1600 px WebP per content hash.
- The renderer receives the whole library and renders at most 300 cards.
- One root is effectively supported; the config schema has a roots array but the scanner takes one path.
- Config is a versioned JSON file; the app exposes a handful of controls.
- Overrides are a separate JSON file keyed by absolute root + relative path.

**Keep**

- Pure `core` show/date logic and the scanner’s file-analysis functions.
- The `artwrapped://` protocol and root containment check.
- Overrides keyed by root + relative path, so they survive rescans.
- The existing config schema and built-in themes.
- The v0.2 visual system.

**Replace**

- The monolithic JSON index and full-library renderer payload.
- Full rescan as the only scan mode.
- Main-process scan execution.
- The 1600 px thumbnail-only derivative.

---

## 2. Research findings

### 2.1 SQLite in Electron 45

I checked the actual Electron runtime rather than guessing:

- Electron **45.7.0**
- Node **24.23.0**
- SQLite **3.54.1**
- `require('node:sqlite')` works in the main process without a flag.
- `DatabaseSync` can create a DB, prepare statements, insert and query.

`node:sqlite` is a release candidate in the current Node docs, not “finished stable”. The trade-off is still strongly in its favour:

| Option | Packaging cost | Runtime cost | Risk |
|---|---|---|---|
| `node:sqlite` | None; built into Electron | Synchronous; same performance league as better-sqlite3 | API may change while RC |
| `better-sqlite3` | Native addon, `electron-rebuild`, asar unpack, ABI care | Stable API | Packaging failure modes |
| `sql.js` | WASM, loads DB into memory | Poor fit for larger libraries | Wrong tool for this |

**Decision:** use `node:sqlite` behind a narrow store interface. If the API changes or a required feature is missing, the same interface can be implemented with `better-sqlite3` without touching the scanner or UI.

Vite/electron-vite may treat `node:sqlite` as a browser external because its builtin list can predate that module. The main build must explicitly externalize `node:sqlite`, and the packaged smoke test must prove the DB opens.

### 2.2 Process model

Electron’s own guidance is explicit: do not block the main process with long CPU or synchronous work. Two options fit:

- **`utilityProcess.fork()`** — separate Node process, crash-isolated, killable, communicates over `parentPort`.
- **`worker_threads` / Piscina** — threads in the main process, cheaper startup, but a native crash can take the app down.

A real scan is long, uses native `sharp`, and must be cancellable. **Decision:** run each scan in a fresh utility process with an internal concurrency limit, then terminate it. Keep the pure scanner usable inline for tests and scripts. If benchmarks show that one process cannot saturate the machine, add a small worker pool or a second utility process; do not start there.

### 2.3 Incremental indexing

The established pattern is a two-tier check:

1. Fast path: compare `relative path + size + mtime`. If unchanged, skip the file entirely.
2. Slow path: when metadata changed, hash the content. If the hash matches the stored record, update the stat fields and reuse the parsed metadata. Only a real content change triggers metadata/thumbs.

Additional rules that matter:

- Store an extractor version. When the parser or thumbnail pipeline changes, re-read affected files even if mtime is unchanged.
- Store a dating fingerprint. When date priority/confidence changes, recompute dates from stored candidates without re-reading files.
- Soft-delete missing files (`missing=1`) rather than deleting overrides; purge later.
- Mark missing only after a complete discovery pass, so a cancelled scan does not hide a library.
- Read/stat consistency: if a file changes during analysis, discard the result and try again next scan.

### 2.4 Windows realities

- **OneDrive / cloud placeholders:** listing and `stat` do not hydrate content, but reading does. A first scan can silently download a huge online-only library. The scanner needs an offline/placeholder report and a clear “make files available offline” hint. A true placeholder check needs Windows attributes/reparse-tag inspection; treat that as a follow-up if it cannot be done cheaply.
- **Timestamp resolution:** FAT/network shares can round mtimes to seconds. Compare milliseconds, but do not assume high resolution. Content hash remains the correctness backstop.
- **Case and Unicode:** Windows paths are case-insensitive and may preserve different Unicode forms. Normalize separators, use consistent Unicode normalization for keys, and compare root paths case-insensitively on Windows.
- **Long paths:** rely on Node’s Windows path handling; add a >260-character path test.
- **Network shares:** latency dominates. Discovery and analysis should be bounded, cancellable, and report per-file failures instead of hanging.

### 2.5 Renderer scale

A 2,000-row JSON payload with candidates and hashes is already wasteful; 10,000 is unacceptable. The renderer should never receive the whole library.

- Query 200 items at a time with filters and an offset.
- Fetch artwork detail (candidates, absolute path, camera) only for date review.
- Fetch a compact year-scoped input for show building, not the full index.
- Generate small library thumbnails and larger previews on demand.

### Sources

- [Node.js — `node:sqlite`](https://nodejs.org/api/sqlite.html)
- [electron-vite — dependency handling](https://electron-vite.org/guide/dependency-handling)
- [Electron — `utilityProcess`](https://www.electronjs.org/docs/latest/api/utility-process)
- [Electron — performance guidance](https://www.electronjs.org/docs/latest/tutorial/performance)
- [Node.js — worker threads](https://nodejs.org/api/worker_threads.html)
- [Node.js — working with different filesystems](https://nodejs.org/en/learn/manipulating-files/working-with-different-filesystems)
- [Microsoft — OneDrive placeholder files](https://learn.microsoft.com/en-us/windows/compatibility/placeholder-files)
- [SQLite — WAL mode](https://sqlite.org/wal.html)

---

## 3. Decisions

| Area | Decision | Why |
|---|---|---|
| Driver | `node:sqlite` | No native addon or rebuild; verified in Electron 45 |
| ORM | None; prepared statements in a `store` package | Small schema; fewer deps; easier packaging |
| DB role | Rebuildable library index, not the only copy of user work | A corrupt DB can be recreated by scanning |
| Config | Keep `config.json` as source of truth | Portable, inspectable, import/export |
| Overrides | Keep `overrides.json` as source of truth; mirror into SQLite `user_state` | Survives DB rebuild; SQL filters still work |
| Roots | Multiple roots are first-class in v0.3.0 | Artists keep work in several folders/drives |
| Scan process | One utility process per scan, cancelled by termination | Main UI stays responsive; native crash isolation |
| Incremental key | root + relative path; size + mtime fast path; content hash verification | Fast rescans without trusting mtime alone |
| Missing files | Soft-delete after a complete scan | Preserves overrides and accidental removals |
| Thumbnails | 480 px thumb; 2000 px preview generated on demand; LRU budget | Lower memory and disk than one 1600 px file for everything |
| Renderer data | Paginated queries + detail on demand + year-scoped show input | Bounded IPC and DOM |
| Settings | Schema-driven form + advanced JSON + import/export | Every config key reachable without a custom form for each |
| File watching | Not in v0.3 | Incremental rescan is fast; watchers add platform edge cases |
| Network | No clients, no toggles that pretend to work | Network features remain v0.4 |
| Encryption | Not in v0.3; the DB holds local paths and metadata, like today’s index JSON | Avoid native SQLCipher complexity; revisit if beta users ask |

---

## 4. Architecture

```
Renderer
  ├─ library query / detail / show input (IPC)
  ├─ scan progress + cancel
  └─ settings form
        │
        ▼
Preload (typed, context-isolated)
        │
        ▼
Main process
  ├─ config.json + overrides.json
  ├─ LibraryStore (SQLite, migrations, queries)
  ├─ artwrapped:// protocol (root containment)
  └─ ScanSupervisor
        │  parentPort messages
        ▼
Utility process
  ├─ discovery walk
  ├─ stat comparison
  ├─ file analysis (EXIF, sharp, hashes)
  ├─ thumbnail generation
  └─ batched records back to main
        │
        ▼
Filesystem + thumbs/
```

New/changed packages:

- **`packages/store`** — schema, migrations, legacy import, typed queries, scan-run records, backup/corruption handling. Depends on `core` types only.
- **`packages/scanner`** — keep pure `analyzeFile` and `scanLibrary`; add discovery, diffing and an incremental runner that can be hosted inline or in the utility process. No Electron imports.
- **`apps/app/src/scan/worker.ts`** — utility-process entry.
- **`apps/app/src/main`** — scan supervisor, IPC, protocol, config/override IO.
- **Renderer** — query-driven library, review detail, settings surface.

Avoid putting SQL in React components or scanner code. The store is the only SQL boundary.

---

## 5. SQLite schema (v1)

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA user_version = 1;

CREATE TABLE roots (
  id             INTEGER PRIMARY KEY,
  key            TEXT NOT NULL UNIQUE,           -- stable hash of the normalized root path
  path           TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  last_scan_at   TEXT,
  missing        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE artworks (
  id                   TEXT PRIMARY KEY,           -- stable hash of root key + relative path
  root_id              INTEGER NOT NULL REFERENCES roots(id) ON DELETE CASCADE,
  relative_path        TEXT NOT NULL,
  abs_path             TEXT NOT NULL,
  file_name            TEXT NOT NULL,
  ext                  TEXT NOT NULL,
  format               TEXT NOT NULL,
  bytes                INTEGER NOT NULL,
  width                INTEGER NOT NULL,
  height               INTEGER NOT NULL,
  content_hash         TEXT NOT NULL,
  perceptual_hash      TEXT,
  date                 TEXT,
  date_source          TEXT NOT NULL,
  date_confidence      REAL NOT NULL,
  date_precision       TEXT NOT NULL,
  date_kind            TEXT NOT NULL,
  candidates_json      TEXT NOT NULL,
  birthtime            TEXT,
  mtime                TEXT,
  mtime_ms             INTEGER NOT NULL,
  is_screenshot        INTEGER NOT NULL DEFAULT 0,
  is_capture           INTEGER NOT NULL DEFAULT 0,
  camera               TEXT,
  excluded             INTEGER NOT NULL DEFAULT 0,
  exclusion_reason     TEXT,
  duplicate_of         TEXT,
  missing              INTEGER NOT NULL DEFAULT 0,
  missing_at           TEXT,
  metadata_version     INTEGER NOT NULL,
  dating_fingerprint   TEXT NOT NULL,
  scanned_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL,
  UNIQUE(root_id, relative_path)
);

CREATE INDEX artworks_root_path ON artworks(root_id, relative_path);
CREATE INDEX artworks_date ON artworks(missing, date);
CREATE INDEX artworks_visible ON artworks(missing, excluded, date);
CREATE INDEX artworks_hash ON artworks(content_hash);
CREATE INDEX artworks_mtime ON artworks(root_id, mtime_ms);

CREATE TABLE user_state (
  root_path      TEXT NOT NULL,
  relative_path  TEXT NOT NULL,
  date           TEXT,
  precision      TEXT NOT NULL,
  date_kind      TEXT NOT NULL,
  hidden         INTEGER NOT NULL DEFAULT 0,
  favorite       INTEGER NOT NULL DEFAULT 0,
  note           TEXT,
  updated_at     TEXT NOT NULL,
  PRIMARY KEY(root_path, relative_path)
);

CREATE TABLE scan_runs (
  id            INTEGER PRIMARY KEY,
  root_id       INTEGER REFERENCES roots(id),
  started_at    TEXT NOT NULL,
  finished_at   TEXT,
  status        TEXT NOT NULL,             -- running | complete | cancelled | failed
  seen          INTEGER NOT NULL DEFAULT 0,
  added         INTEGER NOT NULL DEFAULT 0,
  updated       INTEGER NOT NULL DEFAULT 0,
  unchanged     INTEGER NOT NULL DEFAULT 0,
  missing       INTEGER NOT NULL DEFAULT 0,
  error_json    TEXT
);

CREATE TABLE scan_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE derivative_cache (
  content_hash  TEXT NOT NULL,
  kind          TEXT NOT NULL,             -- thumb | preview
  bytes         INTEGER NOT NULL,
  last_used_at  TEXT NOT NULL,
  PRIMARY KEY(content_hash, kind)
);

CREATE INDEX user_state_flags ON user_state(hidden, favorite);
CREATE INDEX derivative_cache_lru ON derivative_cache(last_used_at);
```

Hidden/favourite stay in `user_state`, not in `artworks`, because they remain user-owned in JSON. Queries join the two tables when filtering by those flags.

`derivative_cache` records the size and last use of each thumbnail/preview so the cache can be trimmed to its budget without walking the whole thumbs directory.

Candidates stay as JSON because they are only read with their artwork and are not queried independently. If candidate search is ever needed, normalize later.

**Pragmas:** WAL, `synchronous=NORMAL`, foreign keys, busy timeout. Run `PRAGMA optimize` after large scans and before closing. Use `VACUUM INTO` for an explicit backup, not on every scan.

---

## 6. Incremental scan algorithm

### Phase A — discovery

1. Resolve every configured root; normalize separators; compare roots case-insensitively on Windows.
2. Walk each root with the existing include/exclude/hidden/symlink rules.
3. Collect candidates with absolute path, relative path and extension.
4. Load stored state for those roots from SQLite: `id, size, mtime_ms, content_hash, metadata_version`.

### Phase B — classify

For each candidate:

- **New** — analyze.
- **Unchanged** — same size and `mtime_ms`, same metadata version → touch `scanned_at`, no file read.
- **Touched / possible change** — stat differs → stream-hash the file. If hash matches and metadata version matches → update stat fields only. Otherwise analyze.
- **Metadata version changed** — re-read metadata even if stat is unchanged.
- **Error** — record file path and error code; continue.

A file that changes during analysis is discarded and retried on the next scan.

### Phase C — analyze

The utility process performs bounded concurrent analysis (start at 4–6 files in flight; benchmark 2/4/6). It returns records in batches. The main process writes each batch in a transaction.

Analysis produces:

- dimensions/orientation
- EXIF/XMP/filename/folder/birthtime/mtime candidates
- content hash and perceptual hash
- capture/screenshot detection
- resolved date
- thumbnail
- metadata version

### Phase D — finish

1. After discovery and analysis complete, mark stored rows not seen in this run as `missing=1`; do not delete them.
2. If a missing file returns, clear `missing` and reuse its row.
3. Recompute duplicates and exclusion reasons from the final stored set.
4. Record a `scan_runs` row and return a report:
   `added / updated / unchanged / missing / skipped / errors`.
5. Do not mark anything missing when the scan is cancelled or a root is unavailable.

### Config changes

- **Dating fingerprint changed** → recompute dates for all rows from `candidates_json`; no file reads.
- **Screenshot/sketchbook/duplicate rules changed** → recompute exclusion/duplicate flags from stored metadata.
- **Include/exclude/recursive/root changes** → prompt for an incremental re-scan.
- **Show/theme/playback/copy changes** → no scan; renderer rebuilds.

### Cancellation

- The supervisor sends a cancel message and, after a short grace period, terminates the utility process.
- The store writes only completed batches.
- The scan run is marked `cancelled`; missing-row marking never runs.
- Next scan is a normal incremental scan.

### Move/rename policy

A renamed file appears as one new row and one missing row. Preserve the missing row and its override. Content-hash move recovery (transfer override when exactly one new file matches one missing hash) is a stretch goal; do not block v0.3 on it.

---

## 7. Performance plan

### Measured v0.2 baseline

Recorded 2026-12-13 on an AMD Ryzen 7 5800X / 16 cores / 24 GB RAM / Windows 11, local SSD. Full reports and method: [benchmarks/README.md](./benchmarks/README.md).

| Files | Cold | Warm thumbs | Changed 5% | Peak RSS | Loop p99 | Thumbs |
|---:|---:|---:|---:|---:|---:|---:|
| 100 | 5.0 s | 216 ms | 483 ms | 218 MB | 33 ms | 31.7 MB |
| 500 | 24.6 s | 1.1 s | 2.2 s | 231 MB | 34 ms | 159.1 MB |
| 2,000 | 102 s | 4.6 s | 8.9 s | 271 MB | 35 ms | 639.6 MB |
| 5,000 | 4.2 min | 11.7 s | 23.7 s | 292 MB | 35 ms | 1,612.4 MB |

Implications:

- Cold scan is ~50 ms/file and linear; 2k is **12 s over the 90 s target**, while 5k (4.2 min) is inside the 5 min stress target.
- “Warm thumbs” is still a full re-read: 4.6 s for 2k and 11.7 s for 5k, both over the 3 s target. Incremental classification is the fix, not more thumbnail caching.
- 1600 px thumbnails cost **640 MB for 2k** and **1.6 GB for 5k**, so the 480 px thumb / on-demand preview split is mandatory.
- Main-loop p99 is 35 ms even at 5k, under the 50 ms gate but too close for slower machines and EXIF-heavy libraries. The utility process is still warranted.
- Peak RSS is ~271 MB for 2k and ~292 MB for 5k; bounded, with headroom before the 600 MB target.

**After Phase 2**, the incremental scanner on the same machine:

| Files | Cold | Warm | Changed subset |
|---:|---:|---:|---:|
| 2,000 | 1.8 min | **212 ms** | 100 files / **5.9 s** |
| 5,000 | 4.7 min | **690 ms** | 250 files / **16.6 s** |

Warm and changed-file targets are met. Cold scanning was derivative-bound; Phase 3's 480 px thumbs and on-demand previews brought 2k cold to **18.9 s** and 5k to **50.0 s**, so every performance target now passes.

The benchmark gate decides whether the utility process alone is enough or a pool is needed.

| Scenario | Target |
|---|---|
| 2,000-file cold scan with thumbnails | < 90 s on local SSD |
| 2,000-file warm rescan, no changes | < 3 s |
| 2,000-file rescan, 50 changed files | < 15 s |
| 5,000-file cold scan | < 5 min |
| Main/renderer event-loop stalls during scan | p99 < 50 ms |
| App RSS during 2k scan | bounded, target < 600 MB |
| Library first paint | < 1 s from cached DB |
| Player | 60 fps, no full library in renderer |

### Derivative pipeline

- `thumbs/<hash>-thumb.webp`: max 480 px, quality ~78. Used by the library.
- `thumbs/<hash>-preview.webp`: max 2000 px, quality ~86. Generated on first play or first full-screen use, not during the first scan.
- `thumbs/<hash>-preview.webp` is cached with an LRU budget (default 2 GB, configurable later). Originals remain untouched.
- Migration: existing 1600 px `<hash>.webp` files become previews; generate 480 px thumbs from them without re-reading originals.
- Orphan cleanup runs after a successful scan and on demand.

This keeps a 2k library’s thumb cache around 40–120 MB instead of several GB, while the player still gets a sharp image.

### Renderer

- `library:query` returns 200 rows: id, date, flags, dimensions, thumb URL.
- Infinite scroll / explicit “Load more”, not 300-card cap.
- `library:artwork` returns detail for review: candidates, absolute path, camera, override.
- `library:show-input` returns compact rows for the selected year; `buildShow` stays in core.
- Keep thumbnails `loading="lazy"` and avoid decoding off-screen previews.

### Benchmark harness

Add `scripts/benchmark-library.mjs`:

1. Generate N unique images in a temp folder (sharp, varied dimensions/noise; no committed binary fixtures).
2. Time a cold scan, a no-change rescan, and a changed-subset rescan.
3. Record wall time, RSS, DB size, thumb size, event-loop delay, and per-phase counts.
4. Run 100 / 500 / 2,000 / 5,000 locally; CI runs the small case only.
5. Emit a markdown/JSON report under `docs/benchmarks/` for the release notes.

Do this before choosing worker count, thumbnail sizes, or claiming targets.

---

## 8. Settings and import/export

### Settings surface

A full-page “Settings” surface in the app shell, grouped as a colophon:

1. **Library** — roots (add/remove/label), include/exclude globs, recursive, hidden files, symlinks, min long edge, max file MB, duplicates, screenshots.
2. **Photos** — sketchbook policy, camera detection, folder hints, include in stats.
3. **Dating** — source priority (reorder), minimum confidence, unknown handling, timezone, creative year start, filename/folder patterns, future dates.
4. **Show** — year, chapters, max pieces, sampling, seed, order, include undated/captured.
5. **Scenes** — intro/chapter/compare/outro toggles; stat selection.
6. **Copy** — artist name, show title, intro/outro, locale, date format.
7. **Playback** — durations, transition, Ken Burns, speed options, loop/autoplay/controls/progress/preload, reduced motion.
8. **Look** — built-in theme, theme import/export. A visual theme editor is a follow-up.
9. **Advanced** — full JSON editor with validation, reset, import/export.

Network and audio are **not** exposed as working toggles in v0.3: the clients do not exist and the player does not consume audio yet. Show a short “arrives in v0.4” note instead of dead controls.

### Schema-driven forms

Create a `settingsFields` metadata table in `packages/config`:

- key path, label, help text, control type, options, min/max, section, advanced flag.
- Renderer renders sections from metadata.
- A test asserts every leaf in `configSchema` has a field or is explicitly marked hidden/advanced.
- Main validates every save with Zod; invalid patches never touch disk.
- Add `npm run schema` using Zod’s JSON Schema generation, publish it under `docs/schema/` and link from CUSTOMIZATION.md.

### Import/export

- **Export profile** (`*.artwrapped.json`): kind, version, config, overrides. No images, no paths rewritten.
- **Import profile**: validate, show a summary (roots, artist name, theme, number of overrides), warn about missing roots, apply config + overrides atomically.
- **Export config only** and **overrides only** remain available from Advanced.
- Theme import/export uses the existing theme schema. Built-in themes are not overwritten.
- Imported paths that no longer exist are kept in config but flagged; the user can relocate a root.

### Change impact

`config:save` should return an impact classification:

- `none` — show/theme/playback/copy changes; renderer rebuilds.
- `dates` — recompute dates from stored candidates.
- `scan` — roots/include/exclude/recursive/photo rules/screenshot/duplicate changes; offer “Re-scan now”.
- `restart` — reserved for future network/audio clients.

---

## 9. Migration and recovery

### From v0.2

1. On startup, open `library.sqlite`; run migrations to the current `user_version`.
2. If the DB is new and `index.json` exists:
   - Import roots, artworks, candidates and scan metadata in one transaction.
   - Write a `legacy-import` scan run.
   - Rename `index.json` to `index.v0.2.json` (keep it; do not delete).
3. Load `overrides.json` into memory and mirror it into `user_state`; the JSON remains authoritative.
4. Do not trust legacy IDs or thumbnails blindly: the next incremental scan verifies stat/hash and generates the new 480 px thumbs.

### Corruption and failure

- If the DB cannot be opened or fails integrity checks:
  - rename `library.sqlite`, `-wal`, `-shm` to `library.corrupt-<timestamp>.*`
  - recreate the schema
  - show a recoverable notice and run an incremental scan
  - `overrides.json` and config are untouched.
- If a migration fails, roll back the transaction and keep the old DB; show a blocking error with the backup path.
- If a root is offline/missing, keep its rows, mark the root `missing`, and do not mark its files missing.
- Add a “Rebuild library index” action in Advanced; it does not touch overrides.

### Downgrade

The v0.2 `index.json` backup and `overrides.json` remain valid, so a user can return to v0.2. The SQLite DB is ignored by v0.2. Document this.

---

## 10. Implementation phases

Estimates are focused working days, not calendar promises.

### Phase 0 — Benchmark and decisions (complete · 2026-12-13)

- Built the synthetic library benchmark harness (`npm run benchmark:library`).
- Recorded v0.2 baselines for 100 / 500 / 2,000 / 5,000 files: cold scan, warm scan, changed subset, memory, event-loop delay, thumbnail size. Reports are in [benchmarks/README.md](./benchmarks/README.md).
- Decisions: `node:sqlite`, a utility process per scan, 480 px thumbs with on-demand previews, incremental classification as the first performance work. No worker pool until a benchmark says one process is not enough.
- Updated this plan with the measured numbers and the implications above.

**Gate met:** the baseline is recorded, not guessed. Phase 1 can start with real numbers.

### Phase 1 — Store and migration (complete · 2026-12-13)

- `packages/store`: schema v1, migrations, prepared statements, typed rows, stable artwork/root keys.
- Legacy `index.json` import; archive to `index.v0.2.json`; `overrides.json` mirrored into `user_state`; corrupt/newer-schema DB handling.
- Six store tests on temp DBs: import/remap, reopen, replace without dropping overrides, empty DB, newer schema, corrupt file.
- Main process opens the store before the window and imports legacy data. The renderer still reads the in-memory index, so the UI is unchanged in this phase.
- Legacy migration smoke (`npm run smoke:legacy`) launches the app twice: import → archive → DB reload, and verifies the override mirror.
- Packaged smoke opens the DB, checks `user_version=1` and a non-zero artwork count.

**Gate met:** a v0.2 index imports without data loss, the DB reloads after a restart, and the packaged app proves `node:sqlite` works. The store is currently a bridge; Phase 2 moves the scanner and queries onto it.

### Phase 2 — Incremental scanner and multi-root (complete · 2026-12-13)

- Discovery/classification split; stat fast path; content-hash verification; metadata and extraction fingerprints.
- Soft-delete, restore, scan runs, error collection and scan warnings.
- Multiple roots, root IDs, per-root photo policy, Add folder in the library header.
- Date selection recomputed from stored candidates when only the dating priority/confidence changes; extraction changes trigger a re-read.
- Incremental tests cover add, modify, touch-only, delete, restore, multi-root and date recomputation.
- 2k benchmark: warm rescan **212 ms** (target <3 s), 100 changed files **5.9 s** (target <15 s). Cold scan remains thumbnail-bound.

**Gate met:** warm and changed-file targets pass; overrides survive; a failed/offline root keeps its existing rows instead of marking them missing.

### Phase 3 — Scan isolation and derivatives (complete · 2026-12-14)

- Utility-process entries and a parent/child scan protocol with throttled progress, cancel/kill and packaged verification.
- 480 px library thumbs, on-demand 2000 px previews, legacy 1600 px thumb migration into the preview slot, preview cache budget and orphan cleanup.
- Scan progress overlay now has a Cancel scan action; cancellation leaves the previous library intact.
- 2k cold scan **18.9 s**, warm **255 ms**, 100 changed **1.1 s**, thumbs **14.6 MB**.
- 5k cold scan **50.0 s**, warm **638 ms**, 250 changed **5.3 s**, thumbs **36.5 MB**.
- Packaged app forces the utility process (no inline fallback) and passes scan → review → play smoke.

**Gate met:** UI stays responsive during a 2k scan; cancel works; packaged smoke scans and plays; all performance targets pass.

### Phase 4 — Renderer data layer (complete · 2026-12-14)

**Goal:** the renderer never owns the library. Full plan: [PHASE-4-RENDERER.md](./PHASE-4-RENDERER.md).

- Shared DTOs, override-aware store pages/counts/detail/bulk groups and snapshot.
- Main builds the show; protocol resolves via an ID map.
- Renderer uses TanStack Query + Virtual: 200-row library pages, virtualized grid, detail-on-demand review.
- No `LibraryIndex` crosses `app:bootstrap`.

**Gate met:** bounded IPC, virtual library, review/override/show parity and packaged smoke.

**Shipped together with settings as v0.3.0.**

### Phase 5 - Settings and import/export (complete · 2026-12-14)

- Settings surface with grouped fields, per-root sketchbook overrides, advanced JSON, reset and save-impact classification.
- Profile export/import with validation, summary dialog, missing-root warnings and atomic persist/rollback; config-only and overrides-only exports.
- JSON Schema generated by `npm run schema` at `docs/schema/config.schema.json`.
- Tests cover profile round-trip, invalid kind/version, missing roots, overrides-only export, scan-impact classification, legacy-thumb migration and the existing invalid-config cases. 68 tests pass; app smoke opens Settings and round-trips a save.

**Gate met:** every active setting is reachable without hand-editing JSON; a profile reproduces the same config and overrides.

### Phase 6 — Hardening and release (complete · 2026-12-14)

- Reran the 2k/5k incremental benchmarks with the v0.3.0 build: 2k 18.9 s cold / 255 ms warm / 1.1 s for 100 changed; 5k 50.0 s cold / 638 ms warm / 5.3 s for 250 changed. Thumbs 14.6 MB / 36.5 MB; peak RSS 319 MB.
- The legacy migration test now builds a v0.2-shaped data dir: `config.json`, `index.json`, `overrides.json` and 1600 px `<hash>.webp` thumbnails. It verifies import/archive, DB reload, override queries, the rescan and the thumbnail upgrade.
- Packaged smoke runs against the released build and a clean data dir.
- Docs, screenshots, changelog and release notes updated; version bumped to 0.3.0.
- The release workflow now reruns typecheck, tests, schema check, packaging and packaged smoke before publishing.

**Gate met:** all performance targets hold; v0.2 data migrates without loss; scan, review, show, settings and packaging pass.

**Total:** roughly 20–24 focused days. The settings surface landed inside the v0.3.0 window, so there is no separate v0.3.1 release.

---

## 11. Release criteria

- 2,000-file cold scan < 90 s; warm rescan < 3 s on the benchmark machine.
- 5,000-file cold scan completes without hangs or unbounded memory.
- Cancel works; a cancelled scan leaves the previous library usable.
- v0.2 `index.json`, overrides, hidden/favourite and config migrate without loss.
- Multiple roots scan and display correctly; per-root sketchbook policy still applies.
- Library queries and date review never send the full library to the renderer.
- Settings: every schema leaf is reachable or explicitly advanced; invalid input is rejected; export/import round-trips.
- No network requests in any v0.3 build.
- Packaged installer and portable EXE pass the scan → review → play smoke test.
- Existing 50+ tests stay green; new store/scanner/migration tests cover the failure modes above.

---

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| `node:sqlite` RC API changes | Store interface; pin Electron; packaged smoke; fallback to better-sqlite3 if needed |
| Vite externalizes `node:sqlite` | Explicit `external` entry; assert the built main file keeps the import |
| DB corruption or failed migration | Transactional migrations; backup; rename corrupt DB; rebuild from scan; overrides untouched |
| Incremental scan misses a change | Size+mtime fast path, hash on change, extractor version, periodic full re-scan action |
| Windows timestamp/Unicode/case bugs | Normalize keys, case-insensitive root checks on Windows, long-path and multi-case tests |
| OneDrive hydration | Offline/placeholder report and guidance; do not silently download without warning |
| Utility process packaging breaks | Separate build entry, packaged smoke, fallback inline scan with a warning |
| Thumbnail cache grows unbounded | 480 px thumbs, on-demand previews, LRU budget, orphan cleanup |
| `node:sqlite` is synchronous | Keep queries small and paginated; write scan records in batches; if main-process writes stall the UI, move the store connection into the utility process |
| Renderer regressions from pagination | Keep existing filters/flows; Playwright smoke covers library, review, player |
| Scope creep into settings/theme editor | Ship v0.3.0 after Phase 4 if needed; theme editor and recipe gallery follow |
| Overrides lost on rename | Preserve missing rows; content-hash recovery as a stretch goal; document the limitation |

---

## 13. Out of scope for v0.3

- Filesystem watchers / live library updates.
- Share cards, MP4 export, year poster.
- Update checks, telemetry, onboarding wizard (v0.4).
- macOS/Linux packaging.
- Cloud sync, accounts, remote libraries.
- Full-text search, tags, albums, colour/style analysis.
- A visual theme editor and recipe gallery; theme JSON import/export only.
- Audio playback (the config exists, but the player does not consume it yet).

---

## 14. Resolved questions

1. **Release split:** shipped as one **v0.3.0**; the settings surface landed inside the same window.
2. **Preview cache budget:** fixed 2 GB default; a setting can come later if beta users hit it.
3. **Rename recovery:** documented limitation; overrides remain keyed by root + relative path.
4. **OneDrive detection:** scan warnings only; no native attribute check in v0.3.
5. **Full re-scan control:** not exposed separately; the normal Re-scan covers rebuilds after a database recovery.

---

## 15. Recommendation

Build the storage layer and incremental scanner first. They are the actual scaling work, and they determine whether the library, date review and settings can stay simple. Keep SQLite as a rebuildable index, keep config and overrides as portable JSON, and run the scan in a utility process.

Ship **v0.3.0 “Real libraries and settings”** when the 2k targets, migration and packaged smoke are green. The settings surface is included because it landed within the same window; keeping a separate v0.3.1 would add release overhead without reducing risk.
