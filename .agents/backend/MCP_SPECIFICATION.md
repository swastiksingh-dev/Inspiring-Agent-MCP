# Backend — MCP Specification

> **Purpose:** how agents connect, what they are told, what they may do, and how the
> server enforces it. **Read with:** `MCP_TOOL_SCHEMAS.md` (exact schemas),
> `SERVER_ARCHITECTURE.md` (transport wiring), `engineering/SECURITY.md`.
> **Requirements:** FR-AGENT-01…09, FR-LIB-05.

## 1. Endpoints & transports

| Transport | Endpoint / command | Who uses it |
|---|---|---|
| Streamable HTTP | `http://localhost:4747/mcp` | OpenCode (remote type), Claude Code, Cursor, any HTTP MCP client |
| stdio bridge | `npx inspiring-agent-mcp --stdio` | Agents that only support stdio (e.g. Claude Desktop) |

**Both transports MUST work.** The HTTP server is the source of truth; the bridge is a proxy.

## 2. Streamable HTTP design (v1 default: stateless)

**Decision:** stateless mode — `sessionIdGenerator: undefined`, a fresh `McpServer`
(with all tools registered) per request, closed when the response ends.

**Why:** single-user local server; no session cleanup, no stale-session bugs, no
"session not found" after a restart, trivially supports many concurrent agents.
OpenCode and other modern clients support stateless Streamable HTTP.

**Fallback (only if a target client requires sessions):** stateful mode with a
`Map<sessionId, { server, transport }>` keyed by `Mcp-Session-Id`, created on
`initialize`, deleted on `DELETE /mcp` or transport close. If you switch, update this
section + handoff and re-run the full MCP integration suite. Do not ship both modes
behind a flag in v1 — pick one and prove it with the OpenCode client test.

**Transport options (always):**

```ts
new StreamableHTTPServerTransport({
  sessionIdGenerator: undefined, // stateless (v1 default)
  allowedHosts: ['localhost:4747', '127.0.0.1:4747'],
  allowedOrigins: [],            // no browser origins; MCP clients are not browsers
  enableDnsRebindingProtection: true,
})
```

Plus the Fastify Origin/Host guard (SERVER_ARCHITECTURE.md §4) in front of `/mcp`.

## 3. Fastify wiring (`src/mcp/server.ts`)

The SDK transport needs raw Node `req`/`res`. Pattern:

1. Register `/mcp` with a passthrough content-type parser (`application/json` → raw body
   already parsed by Fastify is fine if you pass `req.body`; safest is to disable parsing
   for this route and let the transport read the stream — follow the SDK README for the
   installed version and test both POST and GET).
2. `POST /mcp`: build server → connect transport → `transport.handleRequest(req, res, req.body)` → `res.on('close', () => { transport.close(); server.close(); })`.
3. `GET /mcp` / `DELETE /mcp`: in stateless mode, return `405` with a clear message
   ("Stateless server: use POST /mcp"). In stateful mode, dispatch by session id.
4. **Stdio bridge** (`src/cli.ts --stdio`): check `http://127.0.0.1:4747/api/health`;
   if unreachable, spawn the server (`node dist/cli.js` without `--stdio`, detached,
   wait for health, max 10 s); then run `StdioServerTransport` proxying to the HTTP
   endpoint. The bridge MUST NOT open the DB or import `core/` — HTTP only.

## 4. Handshake instructions (FR-AGENT-03)

Pass as `instructions` in the `McpServer` constructor. **Exact text (do not paraphrase):**

```text
You are connected to Inspiring Agent MCP, the user's local taste library.
Call get_taste_profile first. Then call get_folder for the relevant category to get
inherited taste (root, parent, child) and item summaries. Use get_item for full details
and get_item_image for thumbnails, contact sheets, or key frames (vision models only).
Use search_items to find references by description, tags, or folder. When you use a
reference, call log_usage with what it was used for. Save good outputs with save_item —
they go to the user's Inbox for approval. Do not invent file paths; use only paths
returned by these tools.
```

## 5. Tools (14) — summary

Full schemas: `MCP_TOOL_SCHEMAS.md`. Every tool description MUST start with *when to call
it* (agents choose tools from descriptions). Every handler: Zod input → `core/` → compact
JSON text + `structuredContent` (when `outputSchema` is defined). Errors: `isError: true`
with actionable text (see ERROR_HANDLING.md).

| Tool | When to call (description prefix) | Reads / writes |
|---|---|---|
| `get_taste_profile` | **Call first, always.** Returns root `taste.md` + folder tree with counts. | Reads taste + folders |
| `list_folders` | To browse the library structure (optionally from a path, with depth). | Reads folders |
| `get_folder` | To get a folder's inherited taste + item summaries. | Reads folder + taste chain + items |
| `list_items` | To list items in a folder (filters: type, tag, rating, status). | Reads items |
| `search_items` | To find references by text/tags/folder. | Reads FTS |
| `get_item` | To inspect one reference (metadata, paths, frames, usage). **Logs usage.** | Reads item + writes usage row |
| `get_item_image` | To *see* a thumbnail/contact sheet/frame (vision models). **Logs usage.** | Reads image bytes + writes usage row |
| `get_moodboard` | To fetch a whole moodboard for a project. | Reads board + items |
| `list_moodboards` | To discover available boards. | Reads boards |
| `get_random_inspiration` | To break out of a rut (N random approved items, optional folder/tag). | Reads items |
| `save_item` | To save a new reference (file path, text note, or URL) → **Inbox**. | Writes item (`status=inbox`) |
| `update_item` | To edit description/tags/`why_i_like` (marked agent-written). | Writes item fields |
| `log_usage` | After using a reference, to record purpose. | Writes usage row |
| `create_folder` | To propose a folder (marked agent-created). | Writes folder + `taste.md` |

**Permissions (enforced server-side, not just described):**

- Agents can **read** everything approved. Inbox items are visible only via REST (dashboard),
  not via MCP list/search (unless `status` filter explicitly includes them — default excludes).
- Agents can **write**: `save_item` (→ Inbox), `update_item` (metadata only — never `filePath`,
  `status`, or `folderId`), `log_usage`, `create_folder`.
- Agents **cannot**: rename/delete folders or items, approve inbox items, change settings,
  trigger backup/restore/rescan, or access trash. **No such tools exist** (FR-AGENT-08) —
  do not add them "for convenience".
- `save_item` with a file path: the path MUST be inside `homeDir` (validated via `safeJoin`).
  Agents cannot save arbitrary system files. URL saves go through the link-download module.

## 6. Resources & prompts

| URI / name | Returns | Notes |
|---|---|---|
| `inspiring://taste` | Root `taste.md` content (text/markdown) | Global taste profile. |
| `inspiring://folder/{path}/taste` | Inherited taste for that folder path (labelled chain) | `{path}` is URL-encoded folder path, e.g. `Launch%20Videos/SaaS`. |
| `inspiring://moodboard/{id}` | Moodboard JSON (name, description, items) | Same shape as `get_moodboard` output. |
| Prompt `use_my_taste` | Pre-filled prompt (see below) | Optional but required by PRD §9. |

**`use_my_taste` prompt text:**

```text
Before creating anything visual, read my taste profile (get_taste_profile) and the
relevant folder (get_folder), then explain which references you will use and why.
```

Register prompts via `server.registerPrompt` (SDK 1.x). If the installed SDK version
differs, follow its README and record the adaptation in the handoff.

## 7. Agent identity & usage logging

- Extract agent name from MCP client info (`clientInfo.name`, e.g. `opencode`, `claude-code`)
  on `initialize`; fall back to `"unknown-agent"`. Store per-request in the handler closure.
- `get_item` and `get_item_image` MUST write a `usage_log` row (`outcome=unknown`) on success.
  `get_folder`/`list_items`/`search_items` do **not** log (too noisy) — only direct item fetches.
- `log_usage` updates the most recent `unknown` row for that item+agent with the purpose,
  or inserts a new row if none exists. Never overwrite a `good`/`bad` outcome from the agent.
- Activity SSE events (`usage.logged`) fire for every log write (FR-PRODUCT-06).

## 8. Output discipline (for weaker models)

- **Compact JSON + readable text.** `content[0].text` is `JSON.stringify(output, null, 2)`
  (or a short human summary + JSON). Keep lists to the requested `limit`; never dump the
  whole library.
- **Absolute paths** in `get_item` output are intentional (agents need them for local tools).
  They are safe here: localhost-only, single-user machine.
- **Images:** `get_item_image` returns `{ type: 'image', data: <base64>, mimeType }`.
  Cap at the thumbnail/contact-sheet/frame file (never the full original video). If the
  file exceeds ~5 MB, return the thumbnail instead + a note. Non-vision models should use
  `get_item` text + contact-sheet path instead — say so in the tool description.
- **Pagination:** `limit` default 20, max 100 (clamp, do not error). Return `total` + `hasMore`.

## 9. Testing (Session 1)

Integration test with the MCP SDK client (`Client` + `StreamableHTTPClientTransport`):
initialize (assert instructions) → call all 14 tools → read all 3 resources → get prompt →
assert Inbox routing, usage logging, pagination, and error suggestions. See
`engineering/TESTING_STRATEGY.md` §3 for the harness.
