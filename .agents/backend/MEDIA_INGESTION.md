# Backend — Media Ingestion

> **Purpose:** how files and links enter the library safely. **Read with:**
> `MEDIA_ANALYSIS_PIPELINE.md` (what happens after ingest), `engineering/SECURITY.md`.
> **Requirements:** FR-INGEST-01…08.

## 1. Upload pipeline (`POST /api/upload`)

```text
multipart stream ──▶ validate (type/size/name) ──▶ atomic write to library/<folder>/
                 ──▶ sidecar item.json ──▶ DB row (analysis_status=pending)
                 ──▶ enqueue analysis job ──▶ 201 { items, errors }
```

- **Streaming only:** `@fastify/multipart` streams each file to a temp path on disk.
  Never buffer a file in memory (limit is 2 GB). Per-file progress is reported by the
  client (XHR/fetch upload events); the server responds once per batch with per-file results.
- **Batch semantics:** one bad file never fails the batch. Response:
  `{ items: [created…], errors: [{ filename, code, message }] }`. The UI shows successes
  as cards and failures as inline errors with retry.
- **Metadata:** multipart fields `folderId` (required) + optional `title`, `description`,
  `whyILike`, `tags` (JSON string), `rating`. All optional except `folderId` (FR-INGEST-04).
  If `title` is omitted, derive from filename (strip extension, prettify `-`/`_` → spaces).

## 2. Validation (`src/ingest/validate.ts`) — shared by upload, link, and agent save

| Check | Rule | Error |
|---|---|---|
| Extension allowlist | `jpg jpeg png webp gif avif mp4 mov webm mkv pdf md txt` (lowercased) | `UNSUPPORTED_MEDIA` (415) |
| Executable blocklist | `exe com bat cmd sh bash ps1 msi dmg pkg app` + double extensions (`x.mp4.exe`) | `UNSUPPORTED_MEDIA` |
| Size | `sizeBytes ≤ uploadLimitBytes` (default 2 GB, configurable) | `PAYLOAD_TOO_LARGE` (413) |
| Filename | Strip path separators, NUL, control chars; trim; max 180 chars; reject `.`/`..`/empty | `VALIDATION_ERROR` (400) |
| MIME sniff | Extension + magic bytes must agree for images/video (sharp/ffprobe verify later; here: reject obvious mismatches like HTML-as-jpg) | `UNSUPPORTED_MEDIA` |
| Path containment | `safeJoin(homeDir, …)` must stay inside `homeDir` | `VALIDATION_ERROR` (generic message) |

- **Slugify + collision:** stored filename = slugified original; on collision append
  `-2`, `-3`, … Never overwrite (FR-LIB-09). Keep the original name in the sidecar
  (`originalName`) for display.
- **Notes (md/txt):** stored as-is; `type='note'`; no analysis beyond size. Rendered safely
  in the UI (no raw HTML execution).

## 3. Link download — yt-dlp module (`src/ingest/link-download.ts`, Session 3)

**Isolation rule:** ALL yt-dlp logic lives in this one module. No other file imports
`child_process` for downloading. The module is swappable when sites change (PRD §16 risk).

- **Binary management:** `tools/yt-dlp` (or `yt-dlp.exe` on Windows). On first use (or
  "Update downloader" click), download the latest release from the official yt-dlp
  GitHub releases into `tools/` (atomic temp+rename, `chmod +x` on POSIX, verify non-zero
  size + `--version` runs). Never bundle yt-dlp in the npm package. Never auto-update
  in the background — updates are user-triggered only (privacy rule).
- **Invocation:** `yt-dlp --no-playlist -f "bv*+ba/b" --merge-output-format mp4
  -o "<temp>/%(title).80s.%(ext)s" <url>` with a 10-minute timeout, stdout/stderr captured
  (truncated to 4 KB in logs/errors). Progress parsed from `--progress` output → SSE
  `link.progress` (throttled to 1/s).
- **Supported hosts:** YouTube (`youtube.com`, `youtu.be`) and X/Twitter (`x.com`,
  `twitter.com`). Other hosts → clear error ("Only X/Twitter and YouTube links are
  supported in v1. Upload the file instead."). Do not attempt generic downloads.
- **Post-download:** the file goes through the **normal ingest path** (§1–§2): validate,
  save with `source_url`, sidecar, DB row, enqueue analysis. `type` is detected from the
  downloaded file (usually `video`).
- **Errors (each with the manual-upload fallback in the UI):**

  | yt-dlp signal | User message |
  |---|---|
  | Private / login required | "This video is private or requires login. Download it manually and upload the file instead." |
  | Removed / unavailable | "This video was removed or is unavailable. Check the link, or upload the file instead." |
  | Rate limit / 429 | "The site is rate-limiting downloads. Wait a minute and try again, or upload the file instead." |
  | Unsupported URL | "Only X/Twitter and YouTube links are supported. Upload the file instead." |
  | Timeout / network | "Download timed out. Check your connection and try again, or upload the file instead." |
  | Binary missing/broken | "The downloader needs updating. Click 'Update downloader' and try again." |

- **Security:** URL is passed as a single argv element (never shell-interpolated).
  Output path is server-generated inside `tools/tmp/` (never derived from URL/title
  without slugify + safeJoin). Downloaded files are validated like uploads (executables blocked).

## 4. Agent `save_item` ingest paths

- `kind='filePath'`: path MUST resolve inside `homeDir` (safeJoin). File is **copied**
  (not moved) into `inbox/` (or auto-approve folder) + sidecar + DB row. Missing file →
  actionable error. Symlinks pointing outside `homeDir` are rejected.
- `kind='textNote'`: `text` → `<slug>.md` file + `type='note'` item. Max 1 MB.
- `kind='url'`: delegates to §3 (same errors, same fallback — the agent relays the message).
- All three set `status='inbox'`, `created_by='agent'`, `agent_name=<client>` unless
  auto-approve is ON (then `status='approved'` into the configured folder). FR-AGENT-06.

## 5. Background processing & progress

- Ingest itself is synchronous (write + DB row, fast). **Analysis is always async**
  (queue → SSE). The upload response MUST return before analysis completes (FR-INGEST-05).
- Long operations (link download, backup, rescan) return `202` + `jobId` and stream
  progress via SSE. The UI shows progress bars; closing the tab never cancels the job.
- **Failure handling:** any ingest failure cleans up its temp files, writes no DB row
  (or marks the item `failed` with a reason if the file was saved), and returns the
  standard error envelope. Partial batches report per-file outcomes (§1).
