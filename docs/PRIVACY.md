# Privacy & Network Use

ArtWrapped is local-first. Your artwork, metadata, library structure, generated shows, and settings stay on your machine. There is **no account, cloud sync, or server-side storage of your library**.

There are exactly **two** network features:

1. **Update checks**
2. **Anonymous telemetry**

Both are offered during first-run setup, with a one-click opt-out once that wizard ships. Both can be disabled later in Settings → Privacy. Nothing is sent before setup is completed.

**Prototype default:** telemetry is **off** (`network.telemetry: false`) until the setup screen exists; no telemetry client is built yet in v0.3.

---

## 1. What never leaves your machine

- Image files and thumbnails.
- File paths, folder names, and filenames.
- EXIF, XMP, file dates, dimensions, and any other artwork metadata.
- Your artist name, show titles, custom copy, or any text you enter.
- Your OS username or machine name.
- Your music files.

Telemetry never includes artwork data or anything that could reconstruct your library.

---

## 2. First-run choice

The setup wizard will show:

- **Check for updates** — notify me when a new version is available.
- **Send anonymous usage data** — help improve ArtWrapped.

In the prototype, telemetry is not built and defaults to off. When the setup screen ships, both will be presented there and can be switched off before setup finishes. Turning telemetry off:

- stops the client immediately,
- deletes any queued, unsent events,
- and does not affect any other feature.

`network.offlineMode` (advanced config) hard-disables both clients. Blocking the endpoints at a firewall is also safe: the app remains fully functional.

---

## 3. Update checks

| | |
|---|---|
| **Endpoint** | `https://<project-site>/latest.json` (static file) |
| **Frequency** | At startup, then at most once every 24 hours; manual "Check now" |
| **Sent** | A standard HTTPS request. No install ID, version header, or machine details beyond normal HTTP. |
| **Received** | Latest version, release notes URL, download URL |
| **Behaviour** | Compares versions locally, shows a non-blocking notice, links to the release page. **Never downloads or installs silently.** |
| **Opt-out** | Independent of telemetry |

The host can see your IP address, as with any web request. No cookies or identifiers are attached.

---

## 4. Anonymous telemetry

### Why

To learn which features are used, which platforms and formats break, and where the app crashes — so fixes and v1.1 can be prioritised.

### Install ID

A random UUID generated on first run, stored locally. It is **not** derived from hardware, your OS, or any personal information. "Clear telemetry data" rotates it.

### What is sent

- Install ID (random UUID), app version, update channel.
- OS family and version, architecture, locale.
- Coarse feature counters: scans started/completed, shows played, themes used, settings presets, export/import actions.
- Bucketed sizes, e.g. `"500-999"` pieces, `"30-60s"` scan duration, `"40-79"` slides.
- Error codes and counts (e.g. `THUMB_FAIL: 2`). No stack traces, paths, or filenames.
- `sentAt` for the batch (not per-event timestamps).

### What is never sent

- File paths, folder names, filenames, extensions of specific files.
- Image data, thumbnails, EXIF/XMP, dates, dimensions, palettes.
- Artist name, show titles, custom copy, or any free text.
- Usernames, hostnames, hardware IDs, IP-derived location.
- Music filenames or audio content.
- Precise counts or timings that could fingerprint a library.

### Example payload

```json
{
  "schema": 1,
  "installId": "5f3c2a9e-7d41-4b8e-9c1a-2f6e0b7d8a11",
  "sentAt": "2026-12-10T18:04:00Z",
  "app": { "version": "1.0.0", "channel": "stable" },
  "env": { "os": "windows", "osVersion": "11", "arch": "x64", "locale": "en-GB" },
  "events": [
    { "name": "app_started", "count": 1 },
    {
      "name": "scan_completed",
      "props": { "sizeBucket": "500-999", "durationBucket": "30-60s", "formatCount": 3 }
    },
    {
      "name": "show_played",
      "props": { "piecesBucket": "40-79", "theme": "studio-day", "chapters": "month" }
    },
    { "name": "error", "props": { "code": "THUMB_FAIL", "count": 2 } }
  ]
}
```

### Transport, queueing, retention

- Batched HTTPS POSTs to the project collector. Retries are exponential and silent.
- Offline use is normal; events queue locally and are sent when a connection exists, unless telemetry is off.
- Opting out deletes the queue.
- Raw events are retained for **at most 90 days**, then aggregated. Aggregates contain no install IDs.
- IP addresses are used transiently for rate limiting and are not stored with events.
- No cross-site tracking, no advertising, no data selling, no third-party analytics SDKs.

### Endpoint override

`network.telemetryEndpoint` lets forks and self-hosters point at their own collector. `null` uses the official endpoint. The collector schema is documented so anyone can run one.

---

## 5. Site and demo

- The **browser demo** collects no telemetry and makes no update checks. It loads bundled assets and runs entirely client-side.
- The **marketing site** is static: no third-party analytics, ad networks, remote fonts, or tracking cookies. The hosting provider may keep standard access logs (IP, user agent) as any web server does.
- External links (GitHub, releases, docs) open in your system browser only when you click them.

---

## 6. Verifying these claims

- Inspect Settings → Privacy → **Network activity**: every endpoint and the last payload sent.
- Read the telemetry client and collector code in the public repository.
- Run the app with networking disabled — every feature still works.
- Use a proxy or firewall and confirm only the two documented endpoints are contacted.
- The CI pipeline allowlists those endpoints and runs an E2E test asserting zero requests when both options are off.

---

## 7. Changes

Material changes to what is collected will be called out in release notes and this document before shipping. The config/schema version and payload `schema` version are bumped when fields change.
