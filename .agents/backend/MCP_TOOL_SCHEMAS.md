# Backend — MCP Tool Schemas (exact)

> **Purpose:** copy-paste-ready Zod schemas for all 14 tools. Implement exactly these
> names, fields, defaults, and limits. Descriptions are part of the contract (agents
> choose tools from them) — use them verbatim or improve them without losing the
> "when to call" prefix. **SDK rule:** `inputSchema` is a raw Zod shape, not `z.object()`.
> **Requirements:** FR-AGENT-01, FR-AGENT-04, FR-AGENT-05.

## 1. Shared conventions

- `limit`: `z.number().int().min(1).max(100).default(20)` on every list tool.
- `offset`: `z.number().int().min(0).default(0)`.
- `folderPath`: string like `"Launch Videos/SaaS"` (forward slashes, no leading slash).
  Empty string = root. Paths are case-sensitive; on miss, suggest near matches (see §15).
- `itemId` / `folderId` / `moodboardId`: opaque UUID strings from prior tool output.
- Every output includes only the fields listed. No extra fields (keeps agent context small).
- Handlers return `{ content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
  structuredContent: output }` when `outputSchema` is defined; otherwise text only.
  Errors return `{ content: [{ type: 'text', text: message }], isError: true }`.

## 2. `get_taste_profile` — call first, always

```ts
// input: {}
// output: { taste: string, folders: [{ path, name, itemCount, childCount }], totals: { folders, items } }
description: 'Call this FIRST, before any other tool. Returns the global taste profile (root taste.md) and the full folder tree with item counts. Use it to understand the user\'s taste and library structure before searching or creating anything.'
```

## 3. `list_folders`

```ts
// input: { parentPath?: string, depth?: number (1..10, default 1) }
// output: { folders: [{ id, path, name, emoji, color, itemCount, childCount }] }
description: 'List folders in the library, optionally from a parent path and to a depth. Use it to browse categories before calling get_folder or list_items.'
```

## 4. `get_folder`

```ts
// input: { path: string }
// output: { folder: { id, path, name, emoji, color }, inheritedTaste: [{ level, path, content }],
//           items: [ItemSummary], subfolders: [{ id, path, name, itemCount }] }
// ItemSummary: { id, type, title, description, tags, rating, thumbnailPath, durationSec, dominantColors }
description: 'Get one folder\'s details, its inherited taste.md chain (root → parent → this folder, each labelled), item summaries, and subfolders. Use it after get_taste_profile when the task matches a category.'
```

## 5. `list_items`

```ts
// input: { folderPath: string, type?: 'video'|'image'|'gif'|'pdf'|'note'|'link',
//           tag?: string, minRating?: number (1..5), status?: 'approved'|'inbox' (default 'approved'),
//           limit, offset }
// output: { items: [ItemSummary], total, hasMore }
description: 'List items in one folder with optional type/tag/rating filters. Use it to see what references exist in a category. Defaults to approved items only.'
```

## 6. `search_items`

```ts
// input: { query: string (min 1), type?, tag?, folderPath?, minRating?, limit, offset }
// output: { items: [ItemSummary], total, hasMore }
// FTS over title, description, why_i_like, tags, folder path (see DATA_MODEL.md).
description: 'Full-text search across titles, descriptions, why-I-like notes, tags, and folder names. Use it when you know what you are looking for but not where it lives.'
```

## 7. `get_item` — logs usage

```ts
// input: { itemId: string }
// output: { id, type, title, description, whyILike, tags, rating, sourceUrl, filePath (absolute),
//           sizeBytes, width, height, durationSec, dominantColors, status, createdBy, agentName,
//           agentWritten, frames: [{ index, timestampSec, filePath, isSceneCut }],
//           contactSheetPath, sceneTimestamps: [number], usage: { total, good, bad }, folderPath }
// Side effect: writes usage_log row (outcome=unknown) for this agent.
description: 'Get full details for one reference: metadata, notes, absolute file path, key-frame paths, contact-sheet path, scene timestamps, and usage stats. Use it before using a reference in creative work. Calling this logs usage.'
```

## 8. `get_item_image` — logs usage, vision models only

```ts
// input: { itemId: string, kind?: 'thumbnail'|'contactSheet'|'frame' (default 'thumbnail'),
//           frameIndex?: number (required when kind='frame') }
// output: MCP image content block { type: 'image', data: base64, mimeType: 'image/jpeg' }
//         (+ text note if downgraded to thumbnail due to size — see MCP_SPECIFICATION.md §8)
// Side effect: writes usage_log row.
description: 'Return a thumbnail, contact sheet, or key frame as an image for vision-capable models. Use it to SEE a reference. Non-vision models: use get_item text and the contact-sheet path instead.'
```

## 9. `get_moodboard` / `list_moodboards`

```ts
// get_moodboard input: { moodboardId: string }
// get_moodboard output: { id, name, description, items: [{ itemId, title, type, note, thumbnailPath, filePath }] }
// list_moodboards input: {}
// list_moodboards output: { moodboards: [{ id, name, description, itemCount }] }
description: 'Fetch a whole moodboard (a curated set of references for a project) with item details in one call. Use it when a moodboard matches the task.'
description2: 'List available moodboards with item counts. Use it to discover boards before calling get_moodboard.'
```

## 10. `get_random_inspiration`

```ts
// input: { count?: number (1..20, default 5), folderPath?: string, tag?: string }
// output: { items: [ItemSummary] }  // approved only, random order
description: 'Get N random approved references (optionally from a folder or tag) to break out of a rut or spark ideas. Use it when you need fresh inspiration, not a specific reference.'
```

## 11. `save_item` — goes to Inbox

```ts
// input: { title: string, description?: string, whyILike?: string, tags?: string[],
//           rating?: number (1..5), kind: 'filePath'|'textNote'|'url',
//           filePath?: string (absolute, MUST be inside the library home),
//           text?: string (for textNote), url?: string (for url — X/YouTube),
//           folderPath?: string (preferred folder; item still lands in Inbox unless auto-approve is ON) }
// output: { id, status: 'inbox'|'approved', folderPath, message }
// Rules: filePath validated via safeJoin; url goes through link-download module;
//        textNote creates a .md file + item. Agent name recorded from client info.
description: 'Save a new reference (existing file path, text note, or URL) to the library. Items go to the user\'s Inbox for approval by default. Use it to save good references or outputs for the user to review.'
```

## 12. `update_item` — agent edits are marked

```ts
// input: { itemId: string, description?: string, whyILike?: string, tags?: string[] }
// output: { id, agentWritten: true, updatedAt }
// Rules: metadata ONLY. Cannot change filePath, status, folderId, rating, or title.
//        Sets agentWritten=true until the user edits/confirms (FR-AGENT-07).
description: 'Edit an item\'s description, why-I-like note, or tags. Use it to write a description for a reference that lacks one. Your edit is marked agent-written until the user confirms it.'
```

## 13. `log_usage`

```ts
// input: { itemId: string, purpose: string (e.g. "launch video for App X") }
// output: { ok: true, usageId }
// Rules: updates latest unknown row for item+agent, else inserts. Never overwrites good/bad.
description: 'Record what a reference was used for. Call it after using a reference in creative work so the user can see what inspired the output.'
```

## 14. `create_folder` — agent-proposed folders

```ts
// input: { parentPath?: string, name: string, emoji?: string, color?: string }
// output: { id, path, agentCreated: true }
// Rules: creates real dir + taste.md template + DB row. 409-style error if sibling exists.
//        No rename/delete tools exist for agents — this is the only folder write.
description: 'Propose a new folder (created immediately, marked agent-created, with an empty taste.md template). Use it when a reference needs a home that does not exist yet.'
```

## 15. Error messages (exact style — actionable + suggestive)

| Situation | Message pattern |
|---|---|
| Folder not found | `Folder 'Launch' not found. Did you mean: 'Launch Videos'?` (list up to 3 closest by edit distance) |
| Item not found | `Item 'abc' not found. Use search_items or list_items to find it.` |
| Invalid path (outside home) | `Path must be inside the Inspiring Agent library. Got: '<basename>'.` (never echo full attempted path) |
| Frame index out of range | `Frame 99 does not exist. This item has 12 frames (0–11).` |
| Empty search | `No items match 'query'. Try fewer words, or browse with list_folders.` |
| Validation | Zod message + field name, e.g. `limit must be ≤ 100.` |

Never return stack traces, SQL, or absolute server paths in errors (except `get_item`
`filePath`, which is intentional output, not an error).
