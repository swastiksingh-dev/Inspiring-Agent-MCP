# Backend — REST API Specification

> **Consumer:** the React dashboard (`web/`). **Producer:** `src/server/routes.ts`.
> **Rules for every endpoint:** JSON in/out (except upload/download), Zod-validated,
> paginated lists, standard error envelope. Full error spec: `engineering/ERROR_HANDLING.md`.
> **Auth:** none (localhost-only + Origin/Host guard). **Base:** `http://127.0.0.1:4747`.

## 1. Conventions

- **Success:** `200` (read/update), `201` (create), `204` (delete, no body).
- **Errors:** `{ "error": { "code": "…", "message": "…", "details"?: … } }` — see ERROR_HANDLING.md.
  Codes: `VALIDATION_ERROR` (400), `NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413),
  `UNSUPPORTED_MEDIA` (415), `INTERNAL` (500). Never return stack traces.
- **Pagination (all lists):** query `limit` (default 20, max 100), `offset` (default 0).
  Response: `{ "items": […], "total": N, "limit": L, "offset": O }`.
- **IDs:** opaque strings (`crypto.randomUUID()`). Never expose filesystem paths as IDs;
  paths are data fields, validated server-side.
- **Timestamps:** ISO 8601 UTC strings. **Booleans/numbers:** native JSON types.
- **Tags/colors:** JSON arrays of strings (`["launch", "saas"]`, `["#E8805F", …]`).

## 2. Health & settings

| Method | Path | Purpose | Req → Res |
|---|---|---|---|
| GET | `/api/health` | Liveness + version | → `{ ok, version, homeDir, port }` |
| GET | `/api/settings` | Read settings | → `{ libraryLocation, uploadLimitMb, autoApprove, autoApproveFolderId, theme, reducedMotion, analysisConcurrency }` |
| PUT | `/api/settings` | Update settings (partial) | `{ uploadLimitMb?, autoApprove?, autoApproveFolderId?, theme?, reducedMotion? }` → updated settings. `libraryLocation` changes only via `POST /api/settings/move-library`. Port is read-only (never accepted). |
| POST | `/api/settings/move-library` | Move library to a new path (copy+verify+swap) | `{ newPath }` → `{ ok, newPath }`. Validates writable + inside allowed roots; refuses to move into itself. |

## 3. Folders

| Method | Path | Purpose | Req → Res |
|---|---|---|---|
| GET | `/api/folders` | Tree (or subtree) | `?parentId=&depth=` → `{ folders: [{ id, parentId, name, slug, path, emoji, color, sortOrder, itemCount, childCount, createdAt }] }` |
| POST | `/api/folders` | Create (real dir + `taste.md` + DB row) | `{ parentId?, name, emoji?, color? }` → `201` folder. `409` if sibling name exists. |
| PATCH | `/api/folders/:id` | Rename / recolor / reorder | `{ name?, emoji?, color?, sortOrder? }` → folder. Rename moves the dir on disk. |
| POST | `/api/folders/:id/move` | Move (drag-and-drop) | `{ newParentId }` → folder. Refuses cycles + moving into own subtree (`409`). |
| DELETE | `/api/folders/:id` | Trash (never hard delete) | → `204`. Moves dir to `.trash/` + marks DB rows. |
| GET | `/api/folders/:id/taste` | Read `taste.md` | → `{ content, updatedAt }` |
| PUT | `/api/folders/:id/taste` | Write `taste.md` (autosave) | `{ content }` → `{ content, updatedAt }`. Emits `taste.updated`. |

## 4. Items

| Method | Path | Purpose | Req → Res |
|---|---|---|---|
| GET | `/api/items` | List + filter + sort | Query: `folderId?`, `type?`, `tag?`, `minRating?`, `status?` (`approved`/`inbox`), `createdBy?`, `sort?` (`newest`/`rating`/`mostUsed`), `limit`, `offset` → paginated items (summary shape). |
| GET | `/api/items/:id` | Full detail | → item + frames + usage stats + folder path. |
| PATCH | `/api/items/:id` | Edit metadata | `{ title?, description?, whyILike?, tags?, rating? }` → item. User edits clear `agentWritten` flag. |
| DELETE | `/api/items/:id` | Trash | → `204`. |
| POST | `/api/upload` | Multipart upload (see MEDIA_INGESTION.md) | `folderId` field + `files[]` + optional per-file metadata JSON → `201 { items: […] }`. Per-file errors in `errors[]`, never fail the whole batch for one bad file. |
| POST | `/api/items/:id/retry-analysis` | Re-enqueue analysis | → `{ jobId }`. `409` if already running. |
| GET | `/api/search` | FTS + filters | `q`, plus same filters as `GET /api/items` → paginated items. `q` empty → recent items. |

**Item summary shape** (list/search): `{ id, folderId, type, title, description, tags, rating,
status, createdBy, agentName, thumbnailPath, width, height, durationSec, dominantColors,
analysisStatus, createdAt, updatedAt }`.

**Item detail shape** adds: `whyILike`, `sourceUrl`, `filePath`, `sizeBytes`, `agentWritten`,
`frames: [{ index, timestampSec, filePath, isSceneCut }]`, `contactSheetPath`, `analysis`,
`usage: { total, good, bad }`, `folderPath`.

## 5. Inbox

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/inbox` | Paginated inbox items (newest first). |
| POST | `/api/inbox/:id/approve` | `{ folderId }` → item approved + file moved. `409` if already approved. |
| POST | `/api/inbox/:id/reject` | Trash the item. → `204`. |
| POST | `/api/inbox/bulk-approve` | `{ ids: […], folderId }` → `{ approved: N, failed: […] }`. Partial success allowed. |
| POST | `/api/inbox/bulk-reject` | `{ ids: […] }` → `{ rejected: N, failed: […] }`. |

## 6. Moodboards

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/moodboards` | List boards with counts. |
| POST | `/api/moodboards` | `{ name, description? }` → `201` board. |
| GET | `/api/moodboards/:id` | Board + ordered items. |
| PATCH | `/api/moodboards/:id` | Rename / re-describe. |
| DELETE | `/api/moodboards/:id` | Delete board (items are NOT deleted). → `204`. |
| POST | `/api/moodboards/:id/items` | `{ itemId, note? }` → membership. `409` if already on board. |
| DELETE | `/api/moodboards/:id/items/:itemId` | Remove from board. → `204`. |
| POST | `/api/moodboards/:id/reorder` | `{ itemIds: […] }` → ordered board. |

## 7. Usage, links, backup, rescan

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/items/:id/usage` | Usage history for an item (agent, purpose, outcome, time). |
| PATCH | `/api/usage/:id` | `{ outcome: "good" \| "bad" \| "unknown" }` → updated row. |
| POST | `/api/links` | Paste URL → download (Session 3). `{ url, folderId }` → `202 { jobId }` + SSE progress. Errors per MEDIA_INGESTION.md. |
| GET | `/api/links/downloader` | yt-dlp status: `{ installed, version, path }`. |
| POST | `/api/links/downloader/update` | Download/update yt-dlp into `tools/`. → `{ version }`. |
| POST | `/api/backup` | Create backup zip → `201 { path, sizeBytes }`. |
| GET | `/api/backup` | List backups in `backups/`. |
| POST | `/api/backup/restore` | `{ path }` (must be inside `backups/`) → restore with confirm flag `{ confirmed: true }`. |
| POST | `/api/folders/:id/export` | Export single folder as zip → `{ path }`. |
| POST | `/api/moodboards/:id/export` | Export moodboard as zip → `{ path }`. |
| POST | `/api/rescan` | Rebuild index from files + sidecars → `{ folders, items, durationMs }`. |
| GET | `/api/trash` | List trashed folders/items. |
| POST | `/api/trash/:kind/:id/restore` | Restore from trash. |
| DELETE | `/api/trash/:kind/:id` | Permanent delete (explicit only). |

## 8. Files

| Method | Path | Purpose |
|---|---|---|
| GET | `/files/*` | Read-only media (thumbnails, frames, contact sheets, originals). See SERVER_ARCHITECTURE.md §7. No JSON envelope. |

## 9. Client contract rules (for Session 2)

- The dashboard MUST use only this spec + `/api/events`. No direct DB/fs access.
- `web/src/api/client.ts` types MUST mirror these shapes exactly. If the server adds a
  field, the client ignores unknown fields (forward-compatible).
- Breaking changes to this spec require a version bump in `package.json` + handoff note.
