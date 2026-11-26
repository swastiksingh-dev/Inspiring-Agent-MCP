# Engineering — Dependency Policy

> **Purpose:** how dependencies are chosen, added, and upgraded — so weaker models do not
> bloat the stack or swap locked choices. **Owner decision:** lightweight, maintained
> dependencies are allowed; zero-dependency is NOT required.
> **Read with:** `TECH_STACK.md` (the locked list + verified versions).

## 1. Locked vs flexible

- **Locked (do not replace without owner approval):** Fastify, `@modelcontextprotocol/sdk`,
  `better-sqlite3`, `zod`, `sharp`, `ffmpeg-static`/`ffprobe-static`, React/Vite/Tailwind,
  Radix, TanStack Query, Zustand, Vitest/Playwright. Replacing any of these is an
  architecture change (AGENTS.md §7) — stop and ask.
- **Flexible (may add if justified):** small, maintained, single-purpose packages that fill
  a genuine gap (e.g. a masonry helper, a date formatter). Each addition needs a handoff entry:
  package, version, why, what it replaces, license.

## 2. Adding a dependency — checklist

1. **Need first:** can the gap be filled with Node built-ins or an existing dep? (Usually yes
   for dates, UUIDs (`crypto.randomUUID()`), hashing, globbing.)
2. **Maintenance:** last publish < 12 months, open issues triaged, license permissive
   (MIT/Apache/BSD). No abandoned or single-commit packages.
3. **Size:** prefer < 1 MB (gzipped) for runtime deps. No UI kits, no ORMs, no second
   loggers/validators/HTTP clients (see TECH_STACK.md "deliberately NOT added").
4. **Security:** `npm audit` clean (or documented exceptions); no install-time network
   downloads except the approved yt-dlp first-use flow.
5. **Record:** add to `package.json` with `^`, commit `package-lock.json`, update
   `TECH_STACK.md` + handoff. Never add a dep "just in case".

## 3. Upgrading

- **Patch/minor:** safe to take; run full tests after. Update lockfile.
- **Major:** read the changelog/migration guide first; update `TECH_STACK.md` (new version +
  API changes); run the full suite + relevant integration tests; record in handoff.
  Never upgrade a major mid-session to fix an unrelated bug — pin and move on.
- **Known watch items (2026-11-26):** TypeScript 7 (native port — may break tooling; pin
  `^5.9` if so), Zod v4 (v3 syntax breaks), Tailwind v4 (CSS-first, no v3 config),
  React 19, Fastify 5, MCP SDK 1.x (2.x may change transports). See TECH_STACK.md.

## 4. Forbidden

- Bundling yt-dlp via npm (`yt-dlp-exec` etc.) — first-use download only (PRD §5).
- Any package that phones home, collects telemetry, or requires an account/API key for v1.
- Duplicate functionality (two date libs, two icon sets, two markdown renderers).
- `postinstall` scripts that download binaries or mutate the user's machine.
