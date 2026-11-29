# Connect an AI client

Inspiring Agent MCP is a single background server that owns your library. AI clients connect to it in one of two ways:

- **Streamable HTTP** — `http://127.0.0.1:4747/mcp` (the server must already be running).
- **stdio bridge** — `npx -y @swastiksinghdev/inspiring-agent-mcp --stdio` (starts the server if it is not already running, then proxies stdio ↔ HTTP).

Use **`127.0.0.1`**, not `localhost`. On this machine `localhost` resolves to IPv6 `::1` first while the server binds IPv4 only, which gives connection timeouts/refusals.

> **Verification status (research note U-01)**
>
> - ✅ **OpenCode** — verified against this project's own config (`opencode.json.example`) and research notes, OpenCode 2.3.2, 2026-11-27.
> - ✅ **Claude Code** — verified via Context7 docs `/anthropics/claude-code`, 2026-11-29 (CLI subcommands, scopes, `.mcp.json` `mcpServers` shape, transport types).
> - ⚠️ **Claude Desktop, Cursor, Windsurf** — **UNVERIFIED.** No current official docs for these clients were reachable through the available documentation lookup, so their config file shapes below are provided as the commonly used format only. Confirm them against the vendor's current docs before relying on them. Do not treat these snippets as guaranteed.
> - The **server command** (`npx -y @swastiksinghdev/inspiring-agent-mcp --stdio`) is verified; the per-client wrapper around it is what may differ.

## Before you start

1. Check the server is healthy:

   ```bash
   curl.exe -s http://127.0.0.1:4747/api/health
   # {"ok":true,"version":"1.0.0","homeDir":"...","port":4747}
   ```

2. Know your library home. It is stored in a pointer file (`C:\Users\dell\.inspiring-agent\home.json` on this machine → `D:\Inspiring-Labs`) or set with `INSPIRING_AGENT_HOME` / `--home`. Never move or delete it without explicit instruction.

3. After connecting, ask the client to run `get_taste_profile` first. That is the handshake rule and the fastest way to confirm the link works.

---

## OpenCode ✅ verified

OpenCode 2.3.2 reads MCP servers from the **`mcp.servers`** key. The older flat `mcp.<name>` shape produces a connection that fails — do not use it. Configuration can be global (`~/.config/opencode/opencode.json`, read for any git project) or project-local (`opencode.json` at the repo root; project wins on conflict).

### Option A — remote HTTP (recommended when the server is already running)

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "inspiring-agent": {
        "type": "remote",
        "url": "http://127.0.0.1:4747/mcp",
        "enabled": true,
        "timeout": 30000
      }
    }
  }
}
```

### Option B — local stdio (starts the server on demand)

Published install:

```json
{
  "mcp": {
    "servers": {
      "inspiring-agent": {
        "type": "local",
        "command": ["npx", "-y", "@swastiksinghdev/inspiring-agent-mcp", "--stdio"],
        "enabled": true,
        "timeout": 30000
      }
    }
  }
}
```

Windows caveat: spawning `npx` directly from Node fails with `ENOENT` (it is `npx.cmd`). For local development from a source checkout, use `node` with the tsx entry and **absolute** paths (the shorthand in `opencode.json.example` uses paths relative to the project):

```json
{
  "mcp": {
    "servers": {
      "inspiring-agent": {
        "type": "local",
        "command": [
          "node",
          "D:\\Inspiring Agent MCP\\node_modules\\tsx\\dist\\cli.mjs",
          "D:\\Inspiring Agent MCP\\src\\cli.ts",
          "--stdio"
        ],
        "cwd": "D:\\Inspiring Agent MCP",
        "enabled": true,
        "timeout": 30000
      }
    }
  }
}
```

Verify registration with:

```bash
opencode mcp list
```

Without a git project OpenCode reports "No MCP servers configured" — run it from inside a git repo or configure the global file.

---

## Claude Code ✅ verified

Claude Code supports `claude mcp add`, `add-json`, `list`, `get`, `remove`, and `add-from-claude-desktop`. Scopes: `--scope user` (global), `--scope local` (project-local, stored in `~/.claude.json`), and `--scope project` (a committable `.mcp.json` in the repo). A config with no `type` reads as `stdio`; supported transport types include `stdio`, `http`, `sse`, `ws`, `mcpb`.

### Add the stdio bridge (CLI)

```bash
claude mcp add --scope user inspiring-agent -- npx -y @swastiksinghdev/inspiring-agent-mcp --stdio
```

If `npx` is not directly spawnable on your machine, replace the command with `cmd /c npx -y @swastiksinghdev/inspiring-agent-mcp --stdio` or point at `node` with the tsx entry as shown in the OpenCode section.

### Add via JSON

```bash
claude mcp add-json inspiring-agent '{"type":"stdio","command":"npx","args":["-y","@swastiksinghdev/inspiring-agent-mcp","--stdio"]}'
```

### Project `.mcp.json` (project scope, committable)

```json
{
  "mcpServers": {
    "inspiring-agent": {
      "command": "npx",
      "args": ["-y", "@swastiksinghdev/inspiring-agent-mcp", "--stdio"],
      "env": {}
    }
  }
}
```

For the HTTP transport, Claude Code declares `http` as a supported type, but the exact public JSON key for the URL was **not verified** in the docs available here. Use the interactive setup (`claude mcp add` with no arguments) to configure an HTTP server, then confirm the result with `claude mcp get inspiring-agent` rather than hand-writing an unverified snippet.

Verify with:

```bash
claude mcp list
claude mcp get inspiring-agent
```

---

## Claude Desktop ⚠️ UNVERIFIED

Claude Desktop reads `claude_desktop_config.json` (typically under the application data directory). The commonly used shape is:

```json
{
  "mcpServers": {
    "inspiring-agent": {
      "command": "npx",
      "args": ["-y", "@swastiksinghdev/inspiring-agent-mcp", "--stdio"]
    }
  }
}
```

**This config shape is UNVERIFIED (research note U-01).** Confirm the current location and schema in Claude Desktop's official docs. On Windows, `npx` may need to be launched through `cmd /c` or via `node` with the tsx entry. Restart Claude Desktop after editing the file.

---

## Cursor ⚠️ UNVERIFIED

Cursor uses a project file at `.cursor/mcp.json` (and, in some versions, a user-level equivalent). The commonly used shape is:

```json
{
  "mcpServers": {
    "inspiring-agent": {
      "command": "npx",
      "args": ["-y", "@swastiksinghdev/inspiring-agent-mcp", "--stdio"]
    }
  }
}
```

**This config shape is UNVERIFIED (research note U-01).** No current Cursor MCP documentation was reachable through the available lookup. Check Cursor's current docs before relying on this snippet. If the HTTP form is supported in your version, the verified endpoint is `http://127.0.0.1:4747/mcp`.

---

## Windsurf ⚠️ UNVERIFIED

Windsurf has used a user-level `mcp_config.json` (under its configuration directory) with an `mcpServers` object. The commonly used shape is:

```json
{
  "mcpServers": {
    "inspiring-agent": {
      "command": "npx",
      "args": ["-y", "@swastiksinghdev/inspiring-agent-mcp", "--stdio"]
    }
  }
}
```

**This config shape and file location are UNVERIFIED (research note U-01).** No current Windsurf documentation was reachable through the available lookup. Confirm against Windsurf's current docs; if using HTTP, the verified endpoint is `http://127.0.0.1:4747/mcp`.

---

## Generic stdio client ⚠️ wrapper unverified

Any client that can spawn a stdio MCP server can use the verified bridge command:

```bash
npx -y @swastiksinghdev/inspiring-agent-mcp --stdio
```

From a source checkout on Windows, use:

```bash
node "D:\Inspiring Agent MCP\node_modules\tsx\dist\cli.mjs" "D:\Inspiring Agent MCP\src\cli.ts" --stdio
```

The bridge checks `http://127.0.0.1:4747/api/health`; if the server is not running it starts it, then proxies stdio ↔ HTTP MCP. It never opens the database directly. The exact config wrapper differs per client and is not verified here.

---

## Confirm the connection worked

In the client, ask:

> Use my taste profile, then list my folders.

A working connection calls `get_taste_profile` and returns the root `taste.md` plus the folder tree. If it fails:

- Check `/api/health` from a terminal — if the server is down, start it.
- Use `127.0.0.1`, not `localhost`.
- Confirm the config lives under `mcp.servers` for OpenCode (`mcp.<name>` will not work on 2.3.2).
- See [troubleshooting.md](troubleshooting.md) for port, transport, and first-use issues.
