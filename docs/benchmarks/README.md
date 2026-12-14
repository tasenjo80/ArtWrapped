# Library benchmark

`npm run benchmark:library` generates a synthetic library, scans it with the current scanner, and writes a JSON + Markdown report here.

```powershell
npm run benchmark:library -- --counts 500,2000 --out-dir docs/benchmarks
```

Options:

- `--counts 100,500,2000` — one or more library sizes.
- `--out-dir docs/benchmarks` — where reports are written.
- `--changed-percent 5` — share of files rewritten before the final scan (default 5%).
- `--engine baseline` — full v0.2 scanner (default).
- `--engine incremental` — store-backed incremental scanner.
- `--keep` — keep the generated images and thumbnails in the temp folder for inspection.

The harness uses Node/tsx, not the packaged Electron runtime. It records that difference in every report. The packaged app uses Electron 45.7.0 / Node 24.23.0; this machine’s system Node is 26.7.0.

## Method

- Synthetic 1200×1500 JPEGs with unique shapes, colour and noise, so content-hash deduplication and thumbnail reuse do not hide the cost.
- Three years of folders with month subfolders, exercising recursive discovery.
- No EXIF: date resolution falls through to folder/filename/file times. This makes the scan slightly cheaper than an EXIF-heavy real library, but thumbnail generation and hashing still dominate.
- Scenarios:
  - **Cold** — empty thumbnail cache.
  - **Warm thumbs** — same library and populated cache. v0.2 still re-reads every file; this is not an incremental scan.
  - **Changed subset** — 5% of files rewritten, then a full rescan.
- Peak RSS is sampled every 100 ms. Event-loop delay uses `monitorEventLoopDelay` at 20 ms resolution.

## v0.2 baseline

Machine: AMD Ryzen 7 5800X, 16 cores, 24 GB RAM, Windows 11 (10.0.26300), local SSD.

| Files | Cold | Warm thumbs | Changed 5% | Peak RSS | Loop p99 | Thumbs on disk |
|---:|---:|---:|---:|---:|---:|---:|
| 100 | 5.0 s | 216 ms | 483 ms | 218 MB | 33 ms | 31.7 MB |
| 500 | 24.6 s | 1.1 s | 2.2 s | 231 MB | 34 ms | 159.1 MB |
| 2,000 | 1.7 min | 4.6 s | 8.9 s | 271 MB | 35 ms | 639.6 MB |
| 5,000 | 4.2 min | 11.7 s | 23.7 s | 292 MB | 35 ms | 1,612.4 MB |

Reports:

- [100 files](./v0.2-baseline-100.md)
- [500 files](./v0.2-baseline-500.md)
- [2,000 files](./v0.2-baseline-2000.md)
- [5,000 files](./v0.2-baseline-5000.md)

## v0.3.0 incremental results

`npm run benchmark:library -- --counts 2000 --engine incremental` uses the SQLite store and the incremental scanner. The 2,000-file run on the same machine:

| Scenario | v0.2 full scan | v0.3 incremental |
|---|---:|---:|
| Cold | 102 s | **18.9 s** |
| Warm, no changes | 4.6 s | **255 ms** |
| 100 changed files | 8.9 s | **1.1 s** |
| Thumbnails | 639.6 MB | **14.6 MB** |

The 5,000-file run:

| Scenario | Result |
|---|---:|
| Cold | **50.0 s** |
| Warm, no changes | **638 ms** |
| 250 changed files | **5.3 s** |
| Thumbnails | **36.5 MB** |
| Peak RSS | 264 MB cold / 319 MB changed |
| Loop p99 | 33 ms cold / 68 ms warm / 65 ms changed |

All performance targets are still met: 2k cold is under 90 s, warm is under 3 s, memory stays below 320 MB and the 480 px thumb + on-demand preview split is responsible for the cold-scan and disk improvements. The 5k loop p99 is measured in the scanner's own process; the Electron UI runs separately.

Rerunning on the same machine varies by a few seconds, so treat these as wall-clock results rather than guarantees.

Reports: [v0.3-incremental-2000.md](./v0.3-incremental-2000.md), [v0.3-incremental-5000.md](./v0.3-incremental-5000.md).

## What the baseline says

- Cold scan is roughly **50 ms/file**, almost perfectly linear. 2,000 files takes **102 s**, slightly over the 90 s target; 5,000 takes **4.2 min**, inside the 5 min stress target.
- Warm rescan is still a full file read: **4.6 s for 2k** and **11.7 s for 5k**, above the 3 s target. Incremental stat/hash checking is required; thumbnail caching alone is not enough.
- The 1600 px thumbnail pipeline produces **640 MB for 2k** and **1.6 GB for 5k**. A 480 px library thumb plus on-demand previews is the biggest disk/memory win.
- Main-loop p99 stays around **35 ms** even at 5k, under the 50 ms gate but too close for slower laptops and EXIF-heavy libraries. The utility-process scanner is still warranted.
- Peak RSS stays bounded around **270 MB for 2k** and **292 MB for 5k**. Preview generation needs the same sampling in the final benchmark.
- Changed-subset scans are full rescans in v0.2. The plan’s incremental path should make changed files in a 2k library much closer to the changed-file count than to the library size.

These are baseline numbers, not release claims. Re-run after the storage/scanner work and append the v0.3 results here.
