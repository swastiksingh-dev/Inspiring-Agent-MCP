# Engineering — Error Handling

> **Purpose:** one error taxonomy for REST, MCP, and UI. **Rule:** every error is actionable —
> it says what happened, why, and what to do next. Stack traces go to logs, never to clients.
> **Requirements:** FR-AGENT-04, NFR-REL-01.

## 1. Error envelope (REST)

```json
{ "error": { "code": "NOT_FOUND", "message": "Folder 'Launch' not found. Did you mean: 'Launch Videos'?", "details": { "suggestions": ["Launch Videos"] } } }
```

| Code | HTTP | When | Example message |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | Bad input (Zod, traversal, bad names) | "limit must be ≤ 100." |
| `NOT_FOUND` | 404 | Missing folder/item/board/job | "Item '…' not found. Use search_items to find it." |
| `CONFLICT` | 409 | Duplicate name, already running, cycle move | "A folder named 'SaaS' already exists here." |
| `PAYLOAD_TOO_LARGE` | 413 | Over upload limit | "File exceeds the 2 GB limit. Increase it in Settings or compress the file." |
| `UNSUPPORTED_MEDIA` | 415 | Blocked type / magic mismatch | "'.exe' files are not supported. Upload an image, video, PDF, or note." |
| `DOWNLOAD_FAILED` | 502 | yt-dlp failure (Session 3) | Per MEDIA_INGESTION.md §3 table + fallback. |
| `INTERNAL` | 500 | Unexpected (logged with stack) | "Something went wrong on our side. Your files are safe — try again." |

- `details` is optional; include suggestions/field errors when they help. Never include
  stack traces, SQL, absolute server paths, or file contents.
- One Fastify error handler maps everything (Zod errors, Fastify errors, thrown `AppError`s)
  to this envelope. Route handlers throw typed errors; they never format responses manually.

## 2. MCP errors

- Tool failures: `{ content: [{ type: 'text', text: message }], isError: true }`.
  Same message style as REST (actionable + suggestive). See MCP_TOOL_SCHEMAS.md §15.
- Protocol-level errors (bad JSON-RPC, unknown tool): let the SDK format them; do not
  swallow them into `isError` tool results.
- Usage logging happens **only on success**. A failed `get_item` writes no usage row.

## 3. UI error presentation

- **Field errors:** inline under the input (danger text + `aria-describedby`).
- **Action errors:** toast with the server message + optional action (Retry / Upload instead / Undo).
- **Screen errors:** ErrorState component (icon + message + Retry button). Never a blank screen.
- **Analysis failures:** card badge "Analysis failed" + Retry button (item itself is fine).
- **Link failures:** dialog with the specific reason + "Upload the file instead" button (FR-INGEST-07).

## 4. Retry & recovery policy

| Operation | Retry | Notes |
|---|---|---|
| Analysis jobs | 3 attempts, backoff 5 s → 30 s | Persisted; resume after crash (NFR-REL-01) |
| yt-dlp download | No auto-retry (user retries) | Rate limits need human pacing; offer Update downloader |
| DB writes (Windows EBUSY) | 3 retries + backoff | File-locking tolerance |
| SSE disconnect | Client auto-reconnect + full refetch | Server keeps no per-client state |
| Backup/restore/rescan | No auto-retry; clear error + state preserved | Restore validates before swapping |

## 5. Logging rules

- Log errors with stack + context (itemId, jobId, tool name) at `error`; expected client
  errors (404/validation) at `debug`/`info` (not `error` — they are not server faults).
- Never log: file contents, taste bodies, note text, full URLs with query strings, or
  anything that could be personal content beyond names/paths needed for debugging.
