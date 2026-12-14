# Feature Ideas & Tangibility

Source: the Dec 11, 2026 feature list, checked against the current codebase and [ROADMAP.md](./ROADMAP.md).

Status is updated from the original list:

- **Built** — in the prototype today.
- **In progress** — Sprint 2 (date review/overrides) has started.
- **Planned** — scheduled in the roadmap.
- **Roadmap** — post-beta brainstorm.
- **Deferred** — out of scope for now, usually for principle or scope reasons.
- **New** — not scheduled anywhere.

Effort remains the rough S/M/L from the original list. Tangibility is a separate judgement: **High** means it reuses current data and architecture; **Medium** means it needs a new subsystem or real design work; **Low** means it is a bigger bet, conflicts with a principle, or depends on things we do not have.

---

## Dating and trust

| Idea | What it does | Effort | Status | Tangibility |
|---|---|---|---|---|
| Copy-aware dating | Modified-before-creation → trust modified time | S | **Built** | High |
| Bulk-copy detector | Flag groups sharing one creation day | S–M | **Built** (warning) | High |
| Date review screen | Inspect sources, edit dates, hide/favourite | M | **Built** | High |
| Bulk date fixer | Spread a group by modified time, set a month, or shift N days | M | **Built** (spread by mtime; month/shift next) | High |
| Date timeline view | Strip of the year with every piece as a dot | M | New | High |
| Year-only folder dates | `2026/singles` → weak 2026 fallback | S | **Built** | High |
| Custom date patterns | User-defined filename/folder formats | M | New (schema exists) | High |
| Creative-year offset | July-to-June art years | S | New (schema exists) | High |
| App-file dating | Read dates from `.kra`, `.clip`, `.procreate`, `.psd` | L | New | Low–Medium |
| Version history merge | Group v1/v2/final as one piece | M | New | Medium |

**Read:** the trust layer is the most tangible area after Sprint 2. The timeline, custom patterns and creative-year offset are all cheap because the date model already carries precision and candidates. App-file dating and version merging are format/heuristic projects, not date-model projects.

---

## Library and organisation

| Idea | What it does | Effort | Status | Tangibility |
|---|---|---|---|---|
| Favourites and hide | Star/hide pieces | S | **Built** | High |
| Multiple library roots | Combine digital, scans and phone exports | M | Deferred (schema supports it) | High–Medium |
| Tags and series | Commission, study, OC, fan art, series | M | New | Medium |
| Near-duplicate grouping | Use perceptual hashes for WIP/crops/re-exports | M | New (hashes stored) | Medium |
| Incremental rescan | Re-read only changed files | M | **Shipped (v0.3)** | High |
| Watch folder | Pick up new art automatically | M | New | Medium–High |
| Gallery mode | Browse the library outside the show | M | Roadmap | High |
| Import/export settings | Move config, overrides, favourites | S | **Shipped (v0.3)** | High |

**Read:** favourites/hide is part of the current sprint and immediately useful. Multiple roots are mostly UI/UX because the config already supports them; cross-root dedupe and overrides need care. Near-duplicate grouping is tangible but threshold tuning will produce false positives, so it should be reviewable rather than automatic. Tags are probably the better long-term investment than a commission ledger.

---

## Show and player

| Idea | What it does | Effort | Status | Tangibility |
|---|---|---|---|---|
| Music | Track playback; optionally beat-sync | M | Planned (v1.0) | High (playback) / Medium (beat sync) |
| Best-of show | Short cut from favourites | S | Roadmap | High |
| Story recipes | Teaser / full year / month deep dive | M | Planned (v1.0) | High |
| Process reveal | Play WIP stages before the final | M | New | Medium |
| Captions per piece | Title/note under a piece | S | New | High |
| Smart pacing | Shorter holds in busy months, longer on favourites | S | New | High |
| Layouts beyond one-up | Grids, diptychs, collages | M | New | Medium |
| Accessibility pass | Reduced motion, screen-reader text, contrast | M | Planned (v1.0) | High |
| Presenter mode | Second-screen controls | M | New | Low–Medium |

**Read:** captions, smart pacing, best-of and story recipes are direct extensions of the current scene engine and player. Layouts are a real player redesign. Music playback is easy; beat-syncing is an audio-analysis feature and should not block simple playback. Presenter mode is niche until people are showing reels at events.

---

## Stats and insights

| Idea | What it does | Effort | Status | Tangibility |
|---|---|---|---|---|
| Drawing calendar heatmap | GitHub-style drawing days | S | Roadmap | High |
| Streaks | Longest consecutive run | S | Roadmap | High |
| Style evolution | January vs December / year over year | M | Roadmap | Medium |
| Colour evolution | Palette per month as a ribbon | M | Roadmap | Medium |
| Time-of-day profile | Morning/afternoon/night artist | S | New | Low–Medium |
| Artist archetypes | Fun label from work patterns | M | Roadmap | Medium |
| Career wrapped | Multi-year show | M | Roadmap | Medium–High |
| Personal goals | Target piece count/progress | S | New | High |
| Canvas and size trends | Aspect ratio/resolution over time | S | New | High |

**Read:** the cheap, honest stats are the calendar, streaks, canvas trends and goals. Style and colour evolution are emotionally strong but depend on date accuracy and palette extraction; they are the natural “second act” after date review. Time-of-day uses file times, which are often export/copy times, so label it carefully. Archetypes are fun but based on thin data; treat them as a garnish, not a core metric.

---

## Sharing and export

| Idea | What it does | Effort | Status | Tangibility |
|---|---|---|---|---|
| Share cards | 1080×1920 / 1080×1080 stat cards | S | **Planned (Phase 5b)** | High |
| Video export | MP4 of the show, with music | L | **Planned (Phase 5b, basic)** | Medium |
| Year poster | Printable grid of every piece | S | New | High |
| Static web export | Hostable folder/zip of the show | M | New | Medium–High |
| Privacy-safe export | Strip EXIF, names, paths | S | New | High |
| Watermark option | Name/handle on exported art | S | New | High |

**Read:** this is the highest-leverage area for growth per unit of work. Share cards, the year poster, privacy-safe export and a watermark all reuse the show/player data. Static export reuses the demo bundle. Basic MP4 is doable but needs recording/rendering work; it should follow share cards.

---

## Customisation and themes

| Idea | What it does | Effort | Status | Tangibility |
|---|---|---|---|---|
| Full settings UI | Every config key without JSON | M | **Shipped (v0.3)** | High |
| Theme editor | Live colour/font/transition editing | M | Planned (v1.0) | High–Medium |
| Theme from your art | Year palette becomes the theme | S | New | High |
| Custom copy per scene | Edit intro/chapter/outro lines | S | New | High |
| Theme/recipe gallery | Share/install JSON themes and recipes | M | Roadmap | High–Medium |
| Custom CSS | Power-user styling | S | Planned (v1.0) | High |
| Localisation | Translated UI/date formats | M | New | Medium |

**Read:** the config foundation is already there, so these are mostly UI and content. “Theme from your art” needs a palette extractor, which `sharp` can provide. The recipe gallery depends on recipe import/export and a moderation/licensing story, not on rendering.

---

## Platforms and integrations

| Idea | What it does | Effort | Status | Tangibility |
|---|---|---|---|---|
| macOS build | Electron build for Mac artists | M | **Post-beta spike** | Medium–High |
| Linux build | Electron build for Linux | S | Post-beta | Medium |
| Browser “try your folder” | Client-side scan via File System Access API | M | Roadmap | Medium |
| iPad / Procreate import | Guided Procreate export flow | M | New | Low–Medium |
| Headless CLI | `artwrapped render` | M | Roadmap | High (reuses core/scanner) |
| Portfolio site import | RSS/ArtStation/Bluesky imports | L | New | Low |
| Plugin API | Third-party scenes/stats/importers | L | Deferred | Low |

**Read:** the Mac build is more tangible than the original list suggests: the shared core/player and Electron packaging make it a porting/packaging task, not a rewrite. iPad cannot run Electron; that is a separate product. A headless CLI is straightforward because the scanner and story engine are already pure packages. Portfolio imports are brittle and should wait for demand.

---

## Long shots / principle checks

| Idea | What it does | Effort | Status | Tangibility |
|---|---|---|---|---|
| Group Wrapped | Anonymous shared club stats | L | Deferred | Low |
| Art-challenge mode | Inktober/prompt tracking | M | New | Medium |
| Commission ledger | Mark paid work, commission chapter | M | New | Low–Medium |
| On-device subject tagging | Local model labels subjects | L | Deferred | Low |
| Live drawing tracker | Tray app logs drawing sessions | M | New | Low |
| Physical print | Zine/calendar fulfilment | L | New | Low |
| Teacher view | Class/student progress reels | M | New | Low |

**Read:** group features need accounts, consent and a network service; they conflict with the current local-only shape. Subject tagging conflicts with the “no AI analysis” principle unless it is an explicit optional local model. The tracker is a second app; print is logistics; teacher view is a multi-user product. These are bets, not next steps.

---

## The short version

**Most tangible now**
1. Date review + overrides + bulk fixer (Sprint 2)
2. Favourites/hide
3. Date timeline
4. Share cards + year poster + privacy-safe export
5. Best-of show, smart pacing, captions
6. Calendar/heatmap, streaks, canvas trends, goals
7. Theme from art, custom copy
8. Multiple roots, watch folder
9. Static web export
10. macOS packaging spike

**Tangible, but needs a new subsystem**
- MP4 rendering/recording
- Near-duplicate grouping and version merge
- Colour/style evolution
- App-file dating and Procreate import
- Gallery mode and richer layouts
- Presenter mode, headless CLI
- Localisation

**Not very tangible yet**
- Group Wrapped, teacher view, print fulfilment, live tracker
- Portfolio imports
- Plugin API
- On-device subject tagging
- iPad as an app (Electron does not cover it)

## Dependency order

- **Date trust** must precede style/colour/archetype insights and bulk fixes based on “created today” groups.
- **Favourites/hide** must precede best-of and favourite-aware pacing.
- **Share cards** should precede MP4; cards are cheap, reusable and test the sharing loop.
- **Full settings and recipe import/export** must precede a theme/recipe gallery.
- **Multiple roots** should precede cross-root dedupe and web exports.
- **Mac packaging** depends on the Windows packaging pipeline, not on Electron rewrites.
- **Group/AI/teacher** features should wait for a deliberate product decision; they change the local-only promise.

## Effort reality check

The original S/M/L labels are optimistic for anything that adds a new screen or persists data. In this codebase, an S feature usually means 2–4 focused days once tests, docs, empty states, overrides and the demo are included; an M is closer to one to two weeks. The features marked High above are high because they reuse existing data and UI patterns, not because they are one-hour changes.

---

## Agent additions (shelved)

These are proposals from the build side. They are deliberately **not** in the roadmap; they are parked until after v0.4 and beta feedback.

### Realistic extensions

| Idea | What it does | Effort | Tangibility |
|---|---|---|---|
| Metadata health score | One "how trustworthy is this library's dating?" summary, linking to the worst offenders | S | High |
| Date audit timeline | Year strip where dot colour/height encodes confidence and source | S | High |
| Rescan diff | Show new / changed / missing files before committing an index | S | High |
| Filename pattern trainer | User highlights a date in an example filename; ArtWrapped turns it into a reusable pattern | S | High |
| Portable show bundle | Export show + thumbnails + config as one folder/zip that runs without the original library | M | High |
| Gallery plaque export | Museum-style labels with title, date, dimensions, medium and source note | S | High |
| Yearbook PDF | Printable zine/PDF: cover, monthly chapters, favourites, stats | M | High |
| Palette postcards | Postcard-sized colour studies from the year's dominant palettes | S | High |
| Director's cut | Seeded alternate shows: chronological, random, favourites-only, one-per-month | S | High |
| Date confidence heatmap | Calendar view of well-supported vs guessed days | S | High |
| Drawing sessions | Cluster pieces saved within a few hours; longest sitting, most pieces in one session | M | Medium–High |
| Smart frame / wallpaper export | Cropped 16:9 / 4:3 stills for TVs, desktops, digital frames | S | High |
| Calendar export | `.ics` of drawing days and milestones | S | High |
| Local gallery server | Browse a show from another device on the same LAN; no cloud, no accounts | M | Medium |
| Watch-and-rescan diff | Tray watcher that shows new pieces and asks before adding them | M | Medium |
| Voice-note captions | Short local note per piece; optional show captions | M | Medium |
| Series wrapped | Treat a folder/name pattern as a series and give it its own short show | M | Medium–High |
| Private year page | Static HTML export with no EXIF, paths or filenames | M | High |

### Bigger bets

| Idea | What it does | Effort | Tangibility |
|---|---|---|---|
| Timelapse import | Read Procreate/Photoshop timelapse exports and show the build-up before the final | M | Medium |
| Prompt/challenge packs | Import an Inktober/prompt list and tag pieces against it | M | Medium |
| Sketchbook page extraction | Detect paper boundaries and auto-crop photographed pages | M | Medium |
| Smart frame playlist | Sync a year of art to a TV frame on a schedule | S–M | Medium |
| Local watch party | Two devices on a LAN follow the same show, no server | M | Low–Medium |
| Generative soundtrack | Derive a tiny local soundtrack from the year's palette/mood | M | Low–Medium |
| AR mini-gallery | Place a few pieces in a room through a phone/headset | L | Low |
| Artist horoscope | Playful "your year says…" output from real stats, clearly labelled as fun | S | Low–Medium |
| Drawing DNA | Find visual neighbours across years and show "this looks like that" | L | Low |
| AI studio critic | Optional local model feedback on a year's evolution | L | Low (principle) |
| Physical zine fulfilment | Print and ship a yearbook | L | Low |
| Collaborative wrapped | A club pools anonymous stats without exposing files | L | Low (principle/network) |
| Stylus telemetry | Record pen pressure/time from supported tablets for real session stats | L | Low |
| 3D studio gallery | A walkable 3D room of the year's work | L | Low |

**Shelved.** No dates, no commitments; revisit only after v0.4 beta feedback.
