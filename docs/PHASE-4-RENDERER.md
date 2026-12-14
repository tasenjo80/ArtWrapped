# Phase 4 — Renderer Data Layer Plan

Status: implemented · 2026-12-14

Goal: stop sending the whole library to the renderer, keep the 2k/5k experience fast, and make date review and show building work from bounded queries. This is infrastructure for the settings surface, not a new feature phase.

Parent plan: [REAL-LIBRARIES.md](./REAL-LIBRARIES.md).

## Implementation result

- Shared query DTOs live in `packages/core/src/query.ts`.
- `packages/store` has override-aware `queryLibrary`, `queryReview`, `getArtwork`, `getSnapshot` and `getBulkCopyGroups`.
- `app:bootstrap` returns a snapshot, not a library index. Library and review pages are 200/100 rows.
- Show building moved into the main process; the protocol uses an ID map.
- The renderer uses TanStack Query 5.108.7 and TanStack Virtual 3.14.34. The library is an infinite query in a row-virtualized grid; review is a bounded page with a Load more control.
- Date review selects by artwork ID, loads detail on demand and queries bulk groups from the store.
- The suite covers effective-override query/count tests, 2k pagination, library/review pages, bulk groups, settings/profile and legacy-thumb migration; 68 tests pass.
- The legacy 300-card cutoff and full-library renderer state are gone.

---

## 1. What is still wrong

The scanner/store can now handle 5k files in **50 s cold / 638 ms warm**, but the renderer still receives the entire library:

- `app:bootstrap` returns `LibraryIndex` with every artwork, every date candidate, hashes and paths.
- The 2k demo index is ~2.2 MB of JSON; a 5k/EXIF-heavy library is larger.
- The library filters and sorts all artworks in `useMemo`, then renders at most 300 cards.
- Date review filters the whole library in memory and selects by `relativePath`.
- Saving an override returns a whole new `LibraryIndex`, which replaces renderer state.
- `buildShow` receives the full library and builds scenes in the renderer.
- `artwrapped://` resolves an artwork with a linear `find()` on every image request.
- After a scan, the renderer re-fetches all of it through `bootstrap`.

This is the last structural reason a 10k library would feel heavy even though scanning is fast.

### What stays the same

- The visual system and current library/review/player layouts.
- The core show/date/stats logic.
- `overrides.json` as the source of truth, mirrored into `user_state`.
- The SQLite store as the single data boundary.
- The scan worker and on-demand previews.

---

## 2. Research findings

### Query/cache layer

- **TanStack Query 5.108.7** is current, stable, MIT and React 19 compatible.
- **TanStack Query v6** is planned but has no release date. Do not plan on it.
- For a local IPC app, Query gives request deduplication, cache keys, invalidation and infinite-query loading without inventing a bespoke store.
- A tiny custom `useIpcQuery` would save a dependency but would reimplement invalidation, stale pages, pagination and retries. That is not the simplification we need.

**Decision:** add `@tanstack/react-query@^5.108.7` and wrap the renderer in `QueryClientProvider`.

### Virtualization

- **TanStack Virtual 3.14.34** is current and works with React 19.
- Virtualize **rows**, not every card: the virtualizer sees `ceil(total / columns)` rows; each row renders the cards for its columns.
- Use a responsive column count (4–6 on desktop), fixed card height, and `overscan: 4–8` for heavy images.
- Infinite pagination and virtualization solve different problems: pagination bounds IPC payload; virtualization bounds DOM and layout.

**Decision:** add `@tanstack/react-virtual@^3.14.34` for the library grid and date-review list.

### Pagination

- Offset pagination (`LIMIT 200 OFFSET n`) is simple and fast for 2k–20k rows with the current indexes.
- Keyset pagination is better for very deep lists, but adds cursor predicates for filtered, overridden, null-date, and tie-break sorts.
- The UI is infinite scroll; there are no numbered pages.

**Decision:** use offset pagination at 200 rows per page for v0.3, enforce a maximum page size, and benchmark. Move to keyset only if a 20k library shows deep-offset cost.

### Response narrowing

The dominant IPC cost is payload shape, not query time. The renderer must never receive candidates, full paths, hashes or file-system metadata for a grid card.

- **List DTO:** date, source, confidence, precision, kind, flags, dimensions, thumbnail URL. No candidates, no absolute path.
- **Detail DTO:** full artwork plus candidates, absolute path and camera, only when selected in date review.
- **Show:** build in the main process and return scenes, not a year’s worth of artwork rows.
- **Counts:** one bounded aggregate query, not seven renderer-side passes over the library.

---

## 3. Target contract

Define query DTOs in `packages/core` so the store, main and renderer share the same shapes without importing SQLite into the renderer.

```ts
type LibraryFilter =
  | 'included' | 'undated' | 'captures' | 'hidden' | 'favorites' | 'excluded' | 'all';

type ReviewFilter =
  | 'attention' | 'undated' | 'captured' | 'hidden' | 'favorites' | 'all';

interface ArtworkListItem {
  id: string;
  relativePath: string;
  fileName: string;
  date: string | null;
  dateSource: DateSource;
  dateConfidence: number;
  datePrecision: DatePrecision;
  dateKind: DateKind;
  isCapture: boolean;
  excluded: boolean;
  exclusionReason: string | null;
  hidden: boolean;
  favorite: boolean;
  duplicateOf: string | null;
  width: number;
  height: number;
  contentHash: string;
}

interface LibraryPage {
  items: ArtworkListItem[];
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
}

interface LibraryCounts {
  included: number;
  undated: number;
  captures: number;
  hidden: number;
  favorites: number;
  excluded: number;
  all: number;
}

interface LibrarySnapshot {
  rootPaths: string[];
  scannedAt: string;
  summary: LibrarySummary;
  years: number[];
  counts: LibraryCounts;
  reviewCounts: Record<ReviewFilter, number>;
  warnings: string[];
}

interface BulkCopyGroup {
  creation: string;
  count: number;
  fixable: Array<{
    id: string;
    relativePath: string;
    mtime: string;
    birthtime: string;
    isCapture: boolean;
    hidden: boolean;
    favorite: boolean;
    dateSource: DateSource;
  }>;
}
```

`Bootstrap` becomes:

```ts
interface Bootstrap {
  config: AppConfig;
  snapshot: LibrarySnapshot | null;
  appVersion: string;
  platform: string;
  dataDir: string;
}
```

No `LibraryIndex` crosses the IPC boundary after this phase.

---

## 4. Store queries

Add a query module to `packages/store` rather than putting SQL in main or React.

### Effective artwork view

Overrides live in `user_state`. Queries must apply them in SQL, not after pagination, or hidden/favourite filters and counts will be wrong.

Create a reusable SQL fragment/CTE:

```sql
LEFT JOIN user_state u
  ON u.root_path = r.path AND u.relative_path = a.relative_path
```

Effective values:

- date: `CASE WHEN u.date IS NOT NULL THEN u.date ELSE a.date END`
- precision: use override only when override date exists
- kind/source/confidence: override date → manual/1; otherwise scanner values
- hidden/favorite: `COALESCE(u.hidden, 0)` / `COALESCE(u.favorite, 0)`
- excluded: scanner/cache `a.excluded`
- missing rows excluded from all library/review queries

### Methods

```ts
queryLibrary(filter, offset, limit): LibraryPage
queryReview(filter, offset, limit): LibraryPage
getArtwork(id): Artwork | null        // effective, includes candidates
getSnapshot(): LibrarySnapshot
getBulkCopyGroups(): BulkCopyGroup[]
getShowArtworks(year): Artwork[]      // main-process only
```

### Indexes

The existing `artworks_visible (missing, excluded, date)` and `user_state_flags` indexes are a start. Add/verify:

- `(missing, excluded, date DESC, relative_path)` for the library sort.
- `(missing, excluded, is_capture)`, `(missing, excluded)` + user-state join for flags.
- `(root_id, relative_path)` and `(content_hash)` already exist.
- `date_source`, `date_confidence`, `birthtime` for attention/bulk queries if plans show scans.

Run `EXPLAIN QUERY PLAN` in tests for each filter. At 5k rows the target is <10 ms per 200-row page and <20 ms for all counts.

### Filters

- **included:** not excluded, not hidden.
- **undated:** included + no effective date.
- **captures:** included + `is_capture`.
- **hidden:** not excluded + hidden.
- **favorites:** not excluded + favorite.
- **excluded:** excluded.
- **all:** all non-missing rows, including hidden/excluded.

Review filters add **attention**:

```
date IS NULL OR date_confidence < 0.7 OR date_source IN ('birthtime','mtime')
```

Sort attention by the existing score (undated first, then filesystem dates, then low-confidence metadata) with `relative_path` and `id` tie-breakers.

---

## 5. Main-process changes

### Bootstrap and queries

New IPC handlers:

- `library:query` → `LibraryPage`
- `library:review` → `LibraryPage`
- `library:artwork` → `Artwork`
- `library:snapshot` → `LibrarySnapshot`
- `library:bulk-groups` → `BulkCopyGroup[]`
- `show:build` → `Show | null`

Keep `library:scan` but return `LibrarySnapshot` (or `{snapshot}`), not `LibraryIndex`.
Override handlers return the updated list item (or id) plus snapshot; renderer invalidates affected queries.

### Show building

Build the show in main from the selected year:

- Query effective show artworks for the year (and undated if configured).
- Run `buildShow` with the existing config.
- Return the `Show` object.
- Cache key in renderer: year + config revision + library revision.

This removes the year’s artwork rows from the renderer entirely. The current player already consumes `Show`.

### Protocol

Build a lightweight `Map<id, { rootPath, path, contentHash }>` on startup and after scans. `artwrapped://` resolves in O(1) instead of scanning the full library for every image.

### Scan/override invalidation

After a scan or override save:

- reload snapshot/summary;
- increment a `libraryRevision` number included in query keys;
- send a `library:changed` event (optional; mutations already return new snapshot).
- The renderer invalidates library/review/detail/show queries.

---

## 6. Renderer changes

### Query provider

Add `QueryClientProvider` in `main.tsx` with:

- `staleTime` short (e.g., 15 s) because all data is local.
- retry off for IPC errors; show explicit error state.
- `refetchOnWindowFocus: false`.

Query keys:

- `['snapshot']`
- `['library', filter, offset, limit]`
- `['review', filter, offset, limit]`
- `['artwork', id]`
- `['bulk-groups']`
- `['show', year, configRevision, libraryRevision]`

### Library grid

- `useInfiniteQuery` for the active filter, 200 rows/page.
- Flatten pages into an array of list items.
- `useVirtualizer` with row count `ceil(total / columns)`.
- Responsive column count via `ResizeObserver` or a small breakpoint hook; re-measure on resize.
- Fixed card height; each row is a CSS grid with the same columns.
- Trigger `fetchNextPage()` when the last virtual row is near the loaded item count.
- Show skeleton cards for unloaded rows rather than collapsing the scroll area.
- Keep current filter tabs, counts from snapshot, sorting by date desc, and empty state.

Performance targets:

- first paint of a cached 5k library <1 s;
- 200-item page IPC payload <300 KB;
- scroll at 60 fps with no more than ~60–120 mounted cards;
- renderer heap stays flat while scrolling.

### Date review

- Use a paginated review query for the left list (200/page, virtualization if needed).
- Fetch detail on selection (`library:artwork`), not from the list page.
- Selection key switches from `relativePath` to `id`.
- Saving an override:
  - mutation returns updated item + snapshot;
  - invalidate review pages, current detail, library pages, counts and show;
  - keep the selected item visible or advance to the next attention item.
- Bulk copy groups come from `library:bulk-groups`; the confirmation shows the full group, not just the loaded page.

### Show

- Replace renderer `buildShow` with `useQuery(['show', year, revisions])`.
- Keep `estimateShowSeconds` in renderer for the button label, or return it with the show.
- Player receives the returned `Show` unchanged.

### Loading/empty/error states

- Library: skeleton rows while the first page loads; clear inline error with retry.
- Review: list skeleton and detail skeleton separately; no blank modal.
- Show: disabled Play button until the first show resolves; keep previous show while refetching if possible.
- Scan completion: show a small summary notice (“12 new, 3 updated, 2 missing”) from the scan result.

---

## 7. Migration and compatibility

- Keep the `LibraryIndex` shape inside main/store during Phase 4 for show/protocol fallback, but never return it through `app:bootstrap`.
- Keep existing IPC methods as thin wrappers until the renderer is migrated; remove them at the end of the phase.
- Preserve override behavior exactly:
  - override date null leaves scanner date intact;
  - hidden/favourite apply without forcing a date;
  - bulk updates are atomic.
- Preserve the `included`/`undated`/`captures`/`hidden`/`favorites`/`excluded`/`all` semantics.
- The site demo uses its own bundled data and is not affected.

---

## 8. Implementation order

### Step 1 — Query DTOs and store queries (2 days)

- Add shared DTOs to `packages/core`.
- Add effective-override SQL view/query helpers and store methods.
- Seed a 5k test DB and test filter counts, pagination, attention order, bulk groups.
- `EXPLAIN QUERY PLAN` checks.

**Gate:** 200-row pages and counts meet local timing targets; overrides filter correctly.

### Step 2 — Main IPC and show builder (1.5 days)

- New handlers, `Bootstrap` snapshot, show in main, id map for protocol.
- Keep old handlers as wrappers while the renderer catches up.
- Packaged smoke still scans/plays.

**Gate:** old renderer works against the new main; payloads are bounded.

### Step 3 — Renderer query layer + library (2 days)

- Add Query + Virtual dependencies.
- Replace bootstrap library state with snapshot + infinite query + virtual grid.
- Filter tabs, counts, empty/loading/error states.
- Remove the 300-item cap.

**Gate:** 5k library scrolls smoothly; no `LibraryIndex` in renderer.

### Step 4 — Date review (1.5 days)

- Review list/detail queries, id selection, save invalidation, bulk groups.
- Bulk repair and hide/favourite behavior at parity.

**Gate:** review flows pass at 5k with only a bounded page mounted.

### Step 5 — Show + cleanup (1 day)

- Move show building to main; remove renderer `buildShow` usage.
- Remove legacy IPC/`libraryIndex` payloads.
- Update smoke tests, docs, screenshots if UI states change.

**Gate:** scan → review → play → exit works, no full library payload.

### Step 6 — Hardening (1 day)

- 5k/10k synthetic renderer benchmark; memory and scroll.
- Query error injection (DB closed, page out of range).
- Packaged smoke, full tests, site smoke.

**Total:** roughly **8–9 focused days**.

---

## 9. Tests and benchmarks

### Store/query tests

- Counts equal renderer-side expected counts for every filter on a seeded 5k DB.
- Page boundaries: empty page, last page, offset beyond total.
- Overrides: manual date, hidden, favourite, no-date override.
- Attention ordering and bulk groups.
- Query plans use indexes.

### Renderer tests / smoke

- Load library → switch filters → scroll past 300 → open review → save override → play.
- Review an undated piece and a low-confidence piece.
- Bulk copy group on a seeded fixture.
- Empty library and empty filter states.
- Add folder and rescan invalidates queries.

### Performance

- Measure IPC payload sizes for a 200-row page and snapshot.
- Measure renderer heap/DOM node count while scrolling a 5k library.
- Measure first paint from cached DB.
- Keep the existing 2k/5k scanner benchmarks as regression guards.

---

## 10. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Big-bang renderer rewrite breaks review/show | Keep legacy IPC wrappers until each surface migrates |
| Override-aware SQL filters drift from `applyArtworkOverride` | One effective-view helper; parity tests against core |
| Virtual grid + infinite query scroll jumps | Fixed row height, skeletons, overscan, preserve scroll offset per filter |
| Deep offset gets slow at 20k | Benchmark; switch to keyset cursor behind the same query API |
| Query cache shows stale data after scan/override | Revision counter in keys + targeted invalidation |
| Date review loses selection after save | Keep selected id; refetch detail; advance only if it leaves the filter |
| More dependencies bloat renderer | Measure the added JS; code-split the player if the initial bundle grows too much |
| Main still holds full library | Keep only for transition; show/protocol use bounded maps/queries |
| Review bulk group misses page-only members | Query groups from store, not the loaded page |

---

## 11. Out of scope

- Settings UI and import/export (implemented in v0.3.0).
- Search, tags, albums, colour analysis.
- Share cards, MP4, poster export.
- Network features.
- A full theme editor/recipe gallery.

---

## 12. Recommendation

Do the store query contract first, then move the main IPC boundary, then migrate the library grid and review. Keep old wrappers until the renderer is fully switched. The target is not “add pagination to a list”; it is **the renderer never owns the library again**.

If the 5k renderer benchmark or override parity is not clean, stop after Step 4 and keep the old show path until the query layer is proven.
