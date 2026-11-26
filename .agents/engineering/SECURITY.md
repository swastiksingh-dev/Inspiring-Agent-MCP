# Engineering — Security

> **Purpose:** threat model + implementation checklist for a localhost-only, single-user app.
> **Threat context:** the server runs on the user's machine with filesystem access to their
> library. The risks are **browser-based attacks** (malicious websites calling localhost),
> **path traversal** (crafted names/paths escaping the library), and **unsafe content**
> (uploaded files, Markdown, zips). There is no multi-user or internet-facing surface.
> **Requirements:** NFR-SEC-01. **Rule:** every item below is a test, not a hope.

## 1. Network binding & browser-attack defence

- [ ] **Bind `127.0.0.1` only.** Never `0.0.0.0`, never a LAN IP. Log the bound address.
- [ ] **Origin/Host validation** on every route (REST, MCP, SSE, files): allow only
      `Host: localhost:4747` / `127.0.0.1:4747` (+ bare `localhost` in dev) and
      `Origin` absent or same-host. Reject with `403` + standard error envelope.
      This blocks DNS-rebinding (attacker domain → 127.0.0.1) and drive-by `fetch()` from
      malicious pages. Test: request with `Host: evil.com` → 403; with `Origin: https://evil.com` → 403.
- [ ] **MCP transport hardening:** `allowedHosts`/`allowedOrigins`/`enableDnsRebindingProtection`
      set (see MCP_SPECIFICATION.md §2). No CORS wildcard anywhere. No `Access-Control-Allow-Origin: *`.
- [ ] **No telemetry, no outbound calls** except: (a) user-triggered yt-dlp download/update,
      (b) user-triggered link ingestion. No analytics, no update checks, no font/CDN fetches
      at runtime. Fonts and assets are bundled locally.

## 2. Path traversal & filesystem safety

- [ ] **Single choke point:** `core/paths.ts` `safeJoin(homeDir, ...parts)` — `path.resolve`
      then assert `resolved === homeDir || resolved.startsWith(homeDir + path.sep)`.
      Every user-influenced path (uploads, MCP `filePath`, restore zips, `/files/*`,
      folder names) goes through it. Grep must show no other `path.join(homeDir, userInput)`.
- [ ] **Filename sanitisation:** strip `/`, `\`, NUL, control chars; reject `.`/`..`/empty;
      trim; max 180 chars; slugify stored names; collision suffixes (never overwrite).
- [ ] **Symlink defence:** resolve realpaths on read; reject symlinks pointing outside
      `homeDir` (agent `save_item` filePath, restore entries, `/files/*`).
- [ ] **Zip-slip defence (restore):** every zip entry resolved via `safeJoin` against the
      restore dir; entries with `..`, absolute paths, or symlinks are rejected before extraction.
- [ ] **Windows:** handle `EBUSY`/`EPERM` with retry; never delete a file that is still open;
      case-insensitive uniqueness checks.

## 3. Upload & content safety

- [ ] **Allowlist** extensions + magic-byte agreement (MEDIA_INGESTION.md §2). Executables blocked
      (including double extensions). Size limit enforced (default 2 GB, configurable).
- [ ] **Never execute uploads:** no `eval`, no shell interpolation of filenames/URLs (argv arrays
      only), no `Content-Disposition: attachment` tricks, `X-Content-Type-Options: nosniff`
      on `/files/*`, `Content-Security-Policy` on served HTML (default-src 'self').
- [ ] **Safe Markdown:** `react-markdown` without `rehype-raw` (raw HTML never rendered).
      `taste.md` previews, notes, and descriptions all go through the same safe renderer.
      Links get `rel="noopener noreferrer"`. Test: `<script>` / `<img onerror>` in taste.md
      renders as inert text.
- [ ] **MCP `save_item` filePath** must be inside `homeDir` (safeJoin). Agents cannot exfiltrate
      or ingest arbitrary system files. URL saves go through the yt-dlp module only.

## 4. Injection & data safety

- [ ] **SQL:** parameterised queries only (`better-sqlite3` placeholders). No string-built SQL.
      FTS queries sanitised (quote phrases, strip operators) with LIKE fallback.
- [ ] **Command injection:** ffmpeg/ffprobe/yt-dlp spawned with argv arrays; user input is
      always a single argv element. No `exec` with shell strings anywhere (grep to prove).
- [ ] **XSS:** React escapes by default; never use `dangerouslySetInnerHTML` except for
      sanitised Markdown output (and prefer not to at all). JSON responses set
      `Content-Type: application/json`.
- [ ] **Secrets:** none in v1 (no accounts/tokens). Never log file contents, taste bodies,
      or full URLs. Error responses never include stack traces, SQL, or server paths.

## 5. Security test suite (Session 1 + Session 3 review)

Write these as automated tests (Vitest) — each maps to a checkbox above:

1. Traversal: `../`, absolute paths, encoded `%2e%2e`, Windows `..\` in folder/item names → 400.
2. Host/Origin: evil Host/Origin on `/api/*` and `/mcp` → 403. Legit localhost → 200.
3. Upload: `.exe`, double-extension, HTML-as-jpg, oversize file → rejected with correct codes.
4. Markdown: script/event-handler payloads in taste.md → inert in rendered output.
5. Zip-slip: crafted restore zip with `../../evil` entry → rejected, nothing written outside.
6. MCP: `save_item` with `/etc/passwd` path → rejected. Agent tool list has no delete/rename.
7. Binding: server listens on 127.0.0.1 only (assert via `server.address()` in test).

Session 3 re-runs the full suite + manual review against this file. Record results in the handoff.
