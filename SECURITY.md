# Security Policy — Inspiring Agent MCP

Inspiring Agent MCP is a **single-user, localhost-only** application. The server
binds `127.0.0.1:4747`, has no accounts, no telemetry and no startup network
call. It deliberately avoids an internet-facing surface. External calls exist
only when the user triggers a link download, an Openverse asset search, or a
chat with a provider they configured themselves.

## Supported versions

Security fixes target the latest published minor version only. Older versions
are not patched; upgrade to the current release.

## Reporting a vulnerability

**Report privately.** Use GitHub's **Security → Report a vulnerability** form
on this repository (private vulnerability reporting). If that feature is not
available, contact the repository owner privately rather than opening a public
issue. Please include:

- a clear description of the problem and its impact;
- exact reproduction steps, including OS and Node version;
- relevant logs with secrets, tokens and personal paths redacted.

You will get an acknowledgement once the report is triaged. Response times are
best-effort — there is no formal SLA. **There is no bug bounty program in v1.**

Please do not open public issues for unpatched vulnerabilities, and do not test
against anyone else's library or machine.

## Scope

In scope for this local threat model:

- **Path traversal / containment** — escaping the library home via folder or
  item names, MCP `save_item` file paths, `/files/*`, or archive restore
  (zip-slip); symlinks pointing outside the home.
- **Browser-based attacks** — DNS rebinding, drive-by `fetch()` from malicious
  pages, wrong `Host` / `Origin` headers, and any bypass of the loopback-only
  binding or fixed port.
- **Injection** — shell/command injection through ffmpeg or yt-dlp arguments,
  SQL injection, unvalidated SSRF in user-triggered link/AI/asset requests.
- **Unsafe rendering / uploads** — raw HTML or script execution through
  `taste.md`, notes or Markdown previews; executing uploaded files; misleading
  MIME types; oversized uploads; missing `nosniff` / CSP protections.
- **Permission boundaries** — MCP tools that exceed the agent's read/write
  limits (agents must not approve items, delete data, change settings, or run
  programs), or leakage of an encrypted AI key into responses, logs or backups.

Out of scope: vulnerabilities that require already having local code execution
or administrator access, issues in third-party platforms that this app merely
links to, and social engineering of the machine's owner.

## Controls to preserve when changing code

- Keep the fixed `127.0.0.1:4747` bind and the `Host` / `Origin` guard on every
  route (REST, MCP, SSE, files). MCP keeps DNS-rebinding protection enabled.
- Route every user-influenced path through `safeJoin`; reject paths outside the
  library home with a generic error that does not echo the attempted path.
- Enforce extension/size allowlists on every ingest path; spawn binaries with
  argv arrays; never evaluate uploaded content.
- Render Markdown with `react-markdown` **without** `rehype-raw`, so raw HTML
  stays inert. Keep same-origin CSP and `X-Content-Type-Options: nosniff`.
- Keep agent writes gated: `save_item` → Inbox by default, no agent
  rename/delete/approve/settings tools. Secrets stay encrypted at rest,
  write-only and masked in settings responses, and excluded from backups/logs.
- Never add telemetry, accounts, wildcard CORS, or an automatic startup/update
  check. The npm package must not ship internal docs, `.env`, databases or
  `node_modules` (checked by `test/integration/npm-pack.test.ts`).
