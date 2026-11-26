# Documentation Index — Inspiring Agent MCP Agent Pack

> Start here after the root `AGENTS.md`. This file is the map: what each document
> contains, who needs it, and the order to read it. All paths are relative to the
> project root (where this pack was unzipped).

## Reading order (summary)

**Always:** `PRD.md` → `.agents/AGENTS.md` → this file → `PROJECT_BRIEF.md` →
`PRODUCT_REQUIREMENTS.md` → `ARCHITECTURE.md` → `TECH_STACK.md` → `DIRECTORY_STRUCTURE.md` →
previous handoff → your `SESSION_N.md`.

**Session 1 adds:** `backend/*` + `engineering/SECURITY.md`, `ERROR_HANDLING.md`,
`TESTING_STRATEGY.md`, `ACCEPTANCE_CRITERIA.md`.

**Session 2 adds:** `frontend/*` + `backend/REST_API_SPEC.md`.

**Session 3 adds:** `backend/MEDIA_INGESTION.md`, `github/*`, `engineering/PERFORMANCE.md`,
`engineering/DEPENDENCY_POLICY.md`.

---

## Core (read in every session)

| File | What it contains | Read when |
|---|---|---|
| `../PRD.md` | Original PRD v1.0 final (17 sections). Product goals, features, screens, acceptance story. | Session 1 fully; skim later |
| `AGENTS.md` | Central operating manual: authority, honesty rules, locked decisions, workflow. | Every session, first |
| `INDEX.md` | This map. | Every session |
| `PROJECT_BRIEF.md` | Vision, users, goals/non-goals, the launch-video story, success definition. | Every session |
| `PRODUCT_REQUIREMENTS.md` | Every PRD requirement as testable statements + traceability matrix to specs/tests. | Every session |
| `ARCHITECTURE.md` | System diagram, module boundaries, data flow, request lifecycles, failure modes. | Every session |
| `TECH_STACK.md` | Verified stack with exact versions (checked 2026-11-26), responsibilities, alternatives rejected. | Session 1; reference later |
| `DIRECTORY_STRUCTURE.md` | Exact repo layout, file-by-file responsibilities, naming rules. | Session 1; reference later |

## Backend (`backend/`)

| File | What it contains |
|---|---|
| `SERVER_ARCHITECTURE.md` | Fastify app, process model, config, startup/shutdown, SSE, static serving, logging. |
| `REST_API_SPEC.md` | Every REST endpoint: method, path, auth, request/response JSON, errors, pagination. |
| `MCP_SPECIFICATION.md` | MCP server design: transports, handshake instructions, resources, prompts, permissions, agent workflow. |
| `MCP_TOOL_SCHEMAS.md` | Exact Zod input/output schemas + descriptions + error text for all 14 tools. |
| `DATA_MODEL.md` | SQLite DDL, migrations, FTS, indexes, JSON columns, invariants. |
| `STORAGE_AND_FILESYSTEM.md` | `~/InspiringAgent/` layout, sidecars, taste inheritance, trash, backup, rescan, atomic writes. |
| `MEDIA_INGESTION.md` | Upload pipeline, validation, link download (yt-dlp module), errors, fallback. |
| `MEDIA_ANALYSIS_PIPELINE.md` | Job queue, ffmpeg/sharp commands, scene cuts, key frames, contact sheet, colors, retries, caching. |

## Frontend (`frontend/`)

| File | What it contains |
|---|---|
| `UI_UX_SPECIFICATION.md` | All 8 screens, layouts, interactions, empty/loading/error states, command palette, onboarding. |
| `DESIGN_SYSTEM.md` | Color tokens, type scale, spacing, radii, components (button/card/dialog/sheet/toast…), dark + light themes. |
| `MOTION_DESIGN.md` | Every animation: purpose, duration, easing, trigger, reduced-motion behaviour, perf budget. |
| `COMPONENT_ARCHITECTURE.md` | React component tree, state (Zustand + TanStack Query), routing, data flow, file map. |
| `RESPONSIVE_DESIGN.md` | Mobile / tablet / desktop layouts, touch, grids, navigation per breakpoint. |
| `ACCESSIBILITY.md` | Keyboard, focus, ARIA, contrast, screen-reader, reduced-motion, testing checklist. |

## Engineering (`engineering/`)

| File | What it contains |
|---|---|
| `SECURITY.md` | Threat model, localhost binding, Origin/Host + DNS-rebinding, traversal, uploads, Markdown safety, checklist. |
| `PERFORMANCE.md` | Budgets (first paint, search, analysis), caching, virtualisation, stress-test procedure. |
| `ERROR_HANDLING.md` | Error taxonomy, REST/MCP error formats, user-facing messages, retry policy, logging rules. |
| `TESTING_STRATEGY.md` | Unit/integration/e2e strategy, fixtures, coverage targets, CI, what "done" means per session. |
| `ACCEPTANCE_CRITERIA.md` | The 7-step launch-video story + per-feature acceptance tests + release checklist. |
| `DEPENDENCY_POLICY.md` | How deps are chosen/added/upgraded; locked vs flexible; audit rules. |

## Sessions (`sessions/`)

| File | What it contains |
|---|---|
| `IMPLEMENTATION_ROADMAP.md` | The 3-session plan at a glance: goals, boundaries, dependencies, risks. |
| `SESSION_1.md` | Foundation/backend/MCP/analysis: tasks, files, tests, completion criteria, handoff. |
| `SESSION_2.md` | Dashboard/UI/motion: tasks, files, tests, completion criteria, handoff. |
| `SESSION_3.md` | Link download/polish/packaging/README/release: tasks, files, tests, completion criteria. |
| `HANDOFF_TEMPLATE.md` | Copy-paste template for `docs/SESSION_N_HANDOFF.md`. |
| `SESSION_STARTER_PROMPTS.md` | Copy-ready prompts for Sessions 1–3 (paste into OpenCode). |

## GitHub / release (`github/`)

| File | What it contains |
|---|---|
| `README_SPECIFICATION.md` | Complete README structure + copy guidance in the PRD's required order. |
| `BRAND_ASSETS.md` | 8 assets, exact generation prompts, sizes, placement, fallback placeholders. |
| `CONTRIBUTING_AND_RELEASE.md` | CONTRIBUTING, SECURITY, issue templates, versioning, npm publish + GitHub release steps. |

## Decisions (`decisions/`)

| File | What it contains |
|---|---|
| `DECISIONS_AND_ASSUMPTIONS.md` | Locked decisions, assumptions, open uncertainties + recommended resolutions. Append-only log. |
| `RESEARCH_NOTES.md` | What was verified (OpenCode, MCP SDK, npm versions), sources, and what was deliberately NOT researched. |

---

## How to navigate when you are stuck

- **"What should this feature do?"** → `PRODUCT_REQUIREMENTS.md` (find the requirement ID, e.g. `FR-INGEST-03`).
- **"How should the agent call this?"** → `backend/MCP_SPECIFICATION.md` + `MCP_TOOL_SCHEMAS.md`.
- **"What does the dashboard call?"** → `backend/REST_API_SPEC.md`.
- **"Where does this file live?"** → `DIRECTORY_STRUCTURE.md`.
- **"Is this allowed?"** → `AGENTS.md` §6–§7 + `decisions/DECISIONS_AND_ASSUMPTIONS.md`.
- **"How do I know it's done?"** → `engineering/ACCEPTANCE_CRITERIA.md` + your `SESSION_N.md`.
