# v1.0.0 — Give your AI agent taste

First public release of **Inspiring Agent MCP**, a local-first creative inspiration
and taste library for AI agents. Your references stay on your machine; connected
agents read them over MCP so their output reflects your taste instead of generic
defaults.

## What is included

- **29 MCP tools**, 3 resources and the `use_my_taste` prompt, available over
  Streamable HTTP at `http://127.0.0.1:4747/mcp` and through a stdio bridge that
  starts the hidden server on demand.
- **Library**: unlimited folders with `taste.md` inheritance, portable
  `item.json` sidecars, full-text search, filters, moodboards, usage history,
  trash/restore, backup/restore and rescan.
- **Deterministic analysis, no AI model**: key frames, contact sheets, dominant
  colours, audio reports with sound maps, scene cuts and best-effort PDF previews.
- **Dashboard**: library, folder, item detail, Inbox, Moodboards, Activity,
  Settings/Backup, Skill and three-step onboarding, with a full motion system,
  reduced-motion support and keyboard shortcuts.
- **Opt-in in-app AI connection** with an encrypted-at-rest key, multiple-choice
  questions and reviewed proposals — nothing is written until you press Apply.
- **Editing craft kit**: bundled Editor agent, style/motion/sound/QA guides,
  licensed OFL fonts, tested motion recipes, free Openverse asset search and a
  `check_my_edit` gate before rendering.

## Quick start

```bash
npx @swastiksinghdev/inspiring-agent-mcp
# open http://localhost:4747
```

Connect OpenCode with the local stdio entry:

```json
{
  "mcp": {
    "servers": {
      "inspiring-agent": {
        "type": "local",
        "command": ["npx", "-y", "@swastiksinghdev/inspiring-agent-mcp", "--stdio"]
      }
    }
  }
}
```

The bundled **Editor** agent is the recommended main agent for video work — see
`editor-agent/README.md` and the README's "Preferred setup" section.

## Verification for this release

- `npm run typecheck` — 0 errors
- `npm run lint` — 0 errors
- `npm test` — 87 tests passed across 17 files
- `npm run build` — backend and dashboard built
- `npx playwright test` — full browser suite (onboarding, library, upload,
  taste, Inbox, moodboards, skills, settings, accessibility basics)
- `npm pack --dry-run` — verified file list
- Tarball clean install — CLI `--version`, `--help` and `doctor` succeeded

## Privacy and scope

Local-only, single-user, no accounts and no telemetry. The server binds
`127.0.0.1` and validates Host/Origin. Outbound requests happen only when you
trigger a link download, an asset search or a configured AI chat. Link downloads
are for personal reference use; you remain responsible for platform terms and
copyright.

See `CHANGELOG.md` for the full change list and `docs/RELEASE_CHECKLIST.md` for
the owner-run publish steps.
