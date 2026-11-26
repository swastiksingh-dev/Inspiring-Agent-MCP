# Product Requirements — Inspiring Agent MCP

> **Purpose:** every PRD requirement as a testable statement with an ID, so weaker models
> can implement without guessing and reviewers can verify without re-reading the PRD.
> **Source:** `PRD.md` v1.0 final (§§1–17). IDs are stable — use them in code comments,
> tests, and handoffs (e.g. `// FR-INGEST-03`).
> **How to read:** *Requirement* = what must be true. *Spec* = where the detail lives.
> *Test* = where it is verified. If a requirement has no test, that is a gap — flag it.

---

## FR-LIB — Library & organisation (PRD §6, §7, §8.1)

| ID | Requirement | Spec | Test |
|---|---|---|---|
| FR-LIB-01 | Library lives in one user-visible folder, default `~/InspiringAgent/`, overridable via `INSPIRING_AGENT_HOME` env or `--home` flag. | `backend/STORAGE_AND_FILESYSTEM.md` | Session 1 integration: custom `--home` respected |
| FR-LIB-02 | Unlimited-depth nested folders; UI recommends ≤4 levels but MUST NOT hard-limit depth. | `backend/DATA_MODEL.md`, `frontend/RESPONSIVE_DESIGN.md` | Unit: 6-deep tree create/list |
| FR-LIB-03 | Creating a category in the UI creates a real folder on disk + `taste.md` + DB row, atomically. | `backend/STORAGE_AND_FILESYSTEM.md` | Integration: folder exists in all three |
| FR-LIB-04 | Every folder (root included) has an auto-created `taste.md` from the template (`What I like here` / `What I dislike` / `Rules for the agent` / `Keywords`). | `backend/STORAGE_AND_FILESYSTEM.md` | Unit: template content exact |
| FR-LIB-05 | Agent-facing folder reads return **inherited taste**: root → parent → child, clearly labelled per level. Root `taste.md` is the global profile. | `backend/MCP_SPECIFICATION.md`, `backend/STORAGE_AND_FILESYSTEM.md` | Integration: 3-level inheritance order + labels |
| FR-LIB-06 | Folders support create, rename, move (drag-and-drop), delete (→ trash, never hard delete), reorder, emoji/colour, breadcrumbs, item counts. | `backend/REST_API_SPEC.md`, `frontend/UI_UX_SPECIFICATION.md` | Session 2 Playwright: rename/move/trash |
| FR-LIB-07 | Each item has a `item.json` sidecar (title, note, tags, rating, …) next to its file; sidecars make the library portable. | `backend/STORAGE_AND_FILESYSTEM.md` | Integration: sidecar written + read back |
| FR-LIB-08 | SQLite `index.db` is a **rebuildable index**. Deleting it + "Rescan library" rebuilds it from files + sidecars. | `backend/DATA_MODEL.md`, `backend/STORAGE_AND_FILESYSTEM.md` | Integration: delete DB → rescan → same counts |
| FR-LIB-09 | File names are slugified; collisions get a numeric suffix; never overwrite silently. | `backend/STORAGE_AND_FILESYSTEM.md` | Unit: collision suffixing |
| FR-LIB-10 | Trash: deleted folders/items move to `.trash` with restore + permanent-delete (explicit) actions. | `backend/STORAGE_AND_FILESYSTEM.md`, `backend/REST_API_SPEC.md` | Integration: trash → restore round-trip |

## FR-INGEST — Multimedia ingestion (PRD §8.2, §8.4)

| ID | Requirement | Spec | Test |
|---|---|---|---|
| FR-INGEST-01 | Multi-file drag-and-drop upload with **per-file progress**. | `backend/MEDIA_INGESTION.md`, `frontend/UI_UX_SPECIFICATION.md` | Session 2 Playwright: 3 files, progress visible |
| FR-INGEST-02 | Supported types: jpg, png, webp, gif, avif, mp4, mov, webm, mkv, pdf, md/txt (notes). Executables blocked. | `backend/MEDIA_INGESTION.md` | Unit: allowlist + blocklist |
| FR-INGEST-03 | Size limit default **2 GB/file**, configurable in Settings. | `backend/MEDIA_INGESTION.md`, `backend/REST_API_SPEC.md` | Unit: over-limit rejected with clear error |
| FR-INGEST-04 | On upload, user MAY add title, description, `why_i_like`, tags, rating (all optional; UI nudges for a short description). | `frontend/UI_UX_SPECIFICATION.md` | Session 2: upload with metadata persists |
| FR-INGEST-05 | Analysis runs in background; card shows "analysing" shimmer, then updates live via SSE. Upload never waits for analysis. | `backend/MEDIA_ANALYSIS_PIPELINE.md`, `backend/SERVER_ARCHITECTURE.md` | Integration: upload returns before analysis completes |
| FR-INGEST-06 | X/Twitter + YouTube URL ingestion via yt-dlp (downloaded on first use into `tools/`), stored with `source_url`, then analysed. | `backend/MEDIA_INGESTION.md` | Session 3: mocked yt-dlp success + each error case |
| FR-INGEST-07 | Link errors (private/removed/rate-limit) are clear and always offer "upload the file instead". "Update downloader" button exists. | `backend/MEDIA_INGESTION.md`, `frontend/UI_UX_SPECIFICATION.md` | Session 3: error → fallback path works |
| FR-INGEST-08 | File validation + safe filename handling on every ingest path (upload, link, agent save). | `engineering/SECURITY.md`, `backend/MEDIA_INGESTION.md` | Unit: traversal names, unicode, overlong names |

## FR-ANALYSIS — Automatic analysis, no AI (PRD §8.3)

| ID | Requirement | Spec | Test |
|---|---|---|---|
| FR-ANALYSIS-01 | Video: duration, resolution, fps (ffprobe); poster thumbnail; scene-cut detection (`select='gt(scene,0.3)'`); up to **12 key frames** (scene cuts first, then evenly spaced); **contact sheet** (one grid image with timestamps); dominant colors. | `backend/MEDIA_ANALYSIS_PIPELINE.md` | Integration with fixture video: all artefacts exist |
| FR-ANALYSIS-02 | Image/GIF: dimensions, thumbnail, dominant colors (5), aspect ratio. GIFs also get first-frame preview. | `backend/MEDIA_ANALYSIS_PIPELINE.md` | Integration with fixture image/gif |
| FR-ANALYSIS-03 | PDF: first-page thumbnail + page count (best effort; failure is non-fatal). | `backend/MEDIA_ANALYSIS_PIPELINE.md` | Integration with fixture PDF |
| FR-ANALYSIS-04 | Results stored in DB **and** `<file>.analysis/analysis.json`. Failures never block upload; item shows "analysis failed, retry". | `backend/MEDIA_ANALYSIS_PIPELINE.md`, `backend/DATA_MODEL.md` | Integration: corrupt video → item saved + retry works |
| FR-ANALYSIS-05 | Background job queue with retries, progress reporting, caching (thumbnails generated once). | `backend/MEDIA_ANALYSIS_PIPELINE.md`, `engineering/PERFORMANCE.md` | Unit: retry/backoff; perf: 1-min 1080p < 30 s |

## FR-AGENT — Agent intelligence via MCP (PRD §8.5, §8.6, §9)

| ID | Requirement | Spec | Test |
|---|---|---|---|
| FR-AGENT-01 | All **14 tools** exist with exact names: `get_taste_profile`, `list_folders`, `get_folder`, `list_items`, `search_items`, `get_item`, `get_item_image`, `get_moodboard`, `list_moodboards`, `get_random_inspiration`, `save_item`, `update_item`, `log_usage`, `create_folder`. | `backend/MCP_SPECIFICATION.md`, `backend/MCP_TOOL_SCHEMAS.md` | Integration: SDK client calls every tool |
| FR-AGENT-02 | Resources `inspiring://taste`, `inspiring://folder/{path}/taste`, `inspiring://moodboard/{id}` + prompt `use_my_taste` exist. | `backend/MCP_SPECIFICATION.md` | Integration: list/read resources + prompt |
| FR-AGENT-03 | Handshake `instructions` tell agents: call `get_taste_profile` first, then `get_folder`, then `get_item`; log usage; save good outputs. | `backend/MCP_SPECIFICATION.md` | Integration: initialize returns instructions |
| FR-AGENT-04 | Every list call is paginated (`limit` default 20, max 100). Errors are actionable with suggestions ("Did you mean…?"). | `backend/MCP_TOOL_SCHEMAS.md`, `engineering/ERROR_HANDLING.md` | Unit: pagination bounds; error text |
| FR-AGENT-05 | `get_item` returns absolute file path, key-frame paths, contact-sheet path, scene timestamps, usage stats. `get_item_image` returns an MCP image content block. | `backend/MCP_TOOL_SCHEMAS.md` | Integration: paths exist on disk; image block decodes |
| FR-AGENT-06 | `save_item` from an agent creates `status=inbox`, `created_by=agent`, with agent name. **Auto-approve setting defaults OFF.** | `backend/MCP_SPECIFICATION.md`, `backend/REST_API_SPEC.md` | Integration: agent save → Inbox; auto-approve on → chosen folder |
| FR-AGENT-07 | `update_item` accepts description/tags/`why_i_like`; agent edits are marked "agent-written" until user edits/confirms. | `backend/MCP_TOOL_SCHEMAS.md`, `backend/DATA_MODEL.md` | Integration: flag set + cleared on user edit |
| FR-AGENT-08 | Agents may `create_folder` (marked agent-created). **No** agent rename/delete tools. | `backend/MCP_SPECIFICATION.md` | Integration: tool list contains no rename/delete |
| FR-AGENT-09 | Every agent fetch of an item is logged (agent name, optional purpose). `log_usage` records purpose. User marks outcome good/bad; item shows "used N times, M good". | `backend/MCP_SPECIFICATION.md`, `backend/DATA_MODEL.md` | Integration: fetch → usage row; mark good → stats update |

## FR-PRODUCT — Additional functionality (PRD §8.7–§8.11)

| ID | Requirement | Spec | Test |
|---|---|---|---|
| FR-PRODUCT-01 | Moodboards: group items for a project; agent fetches whole board in one call; drag items in from library. | `backend/REST_API_SPEC.md`, `frontend/UI_UX_SPECIFICATION.md` | Session 2: create board, drag item, fetch via MCP |
| FR-PRODUCT-02 | Search: FTS over title, description, notes, tags, folder names. Filters: type, folder, tag, rating, color, created-by, status. Sort: newest, rating, most-used. | `backend/DATA_MODEL.md`, `backend/REST_API_SPEC.md` | Integration: FTS + each filter + each sort |
| FR-PRODUCT-03 | Backup: one-click zip of library (files + sidecars + DB) into `backups/`. Restore from zip with confirm. Export single folder/moodboard as zip. | `backend/STORAGE_AND_FILESYSTEM.md`, `backend/REST_API_SPEC.md` | Integration: backup → wipe → restore → counts match |
| FR-PRODUCT-04 | Settings: port shown read-only (fixed 4747); editable library location (with move helper), upload limit, auto-approve, theme (dark default, light optional), reduced-motion toggle, downloader update. | `backend/REST_API_SPEC.md`, `frontend/UI_UX_SPECIFICATION.md` | Session 2: each setting persists across restart |
| FR-PRODUCT-05 | Onboarding (first run, 3 steps): (1) name first categories (starter packs: Launch Videos, UI Screens, Motion, Photography, Branding), (2) upload first reference, (3) copy agent connect snippet (OpenCode/Claude Code/Cursor — verify formats). | `frontend/UI_UX_SPECIFICATION.md` | Session 2 Playwright: full onboarding flow |
| FR-PRODUCT-06 | Live activity feed (SSE): agent reads/saves, uploads, analysis events; sidebar pulse on new events. | `backend/SERVER_ARCHITECTURE.md`, `frontend/UI_UX_SPECIFICATION.md` | Integration: event emitted on MCP read + agent save |

## FR-UI — Dashboard (PRD §10)

| ID | Requirement | Spec | Test |
|---|---|---|---|
| FR-UI-01 | 8 screens: Home/Library, Folder view, Item detail, Inbox, Moodboards, Activity, Settings/Backup, Onboarding. | `frontend/UI_UX_SPECIFICATION.md` | Session 2: each screen reachable + screenshot-checked |
| FR-UI-02 | Visual identity: bg `#0B0B0C`, surface `#141414`, raised `#1B1B1C`, border `#262626`, text `#EDEDED`, muted `#8A8A8A`, accent `#E8805F`, secondary `#3E6FB0`; Geist Mono/JetBrains Mono + Inter; retro-terminal/pixel-art; original mascot. | `frontend/DESIGN_SYSTEM.md` | Visual review vs tokens; no off-palette colors |
| FR-UI-03 | Motion per PRD §10.3 (ASCII hero, mascot, staggered cards, hover scrub, upload fall, shimmer, shared-element, spring tree, drop glow, activity pulse, command palette), all respecting `prefers-reduced-motion` + in-app toggle. | `frontend/MOTION_DESIGN.md` | Session 2: reduced-motion disables all non-essential motion |
| FR-UI-04 | Keyboard navigable, visible focus, Radix ARIA, contrast AA, responsive to tablet width (and mobile per `RESPONSIVE_DESIGN.md`). | `frontend/ACCESSIBILITY.md`, `frontend/RESPONSIVE_DESIGN.md` | Lighthouse a11y ≥ 90; keyboard-only walkthrough |
| FR-UI-05 | Command palette (`Cmd/Ctrl+K`), search focus (`/`), Inbox shortcuts (A/D/J/K). | `frontend/UI_UX_SPECIFICATION.md`, `frontend/ACCESSIBILITY.md` | Session 2 Playwright: shortcuts work |

## NFR — Non-functional (PRD §13)

| ID | Requirement | Spec | Test |
|---|---|---|---|
| NFR-SEC-01 | Bind `127.0.0.1` only; validate Origin/Host; DNS-rebinding protection; path-traversal protection; filename sanitisation; upload limits; safe Markdown; no execution of uploads; no telemetry; no external calls except user-triggered downloads/updates. | `engineering/SECURITY.md` | Security test suite (see SECURITY.md checklist) |
| NFR-PERF-01 | First paint < 1.5 s @ 1,000 items; search < 100 ms; 1-min 1080p analysis < 30 s; thumbnails cached. | `engineering/PERFORMANCE.md` | Session 3 stress test (5,000 items) |
| NFR-REL-01 | Job queue with retries; atomic writes (temp + rename); versioned migrations; rescan always rebuilds index; crash recovery. | `backend/MEDIA_ANALYSIS_PIPELINE.md`, `backend/STORAGE_AND_FILESYSTEM.md` | Integration: kill mid-analysis → restart → completes |
| NFR-COMPAT-01 | macOS, Windows, Linux; Node 20+. CI matrix where possible. | `engineering/TESTING_STRATEGY.md` | CI green on 3 OSes (Session 3) |
| NFR-QUAL-01 | Strict TS, no `any` without comment, small modules, typed public functions, JSDoc on core exports, 80%+ coverage on `core/`+`mcp/`, lint+tests green before session end. | `engineering/TESTING_STRATEGY.md` | CI gates |

## Traceability matrix (PRD section → this pack → acceptance)

| PRD § | Covered by | Acceptance |
|---|---|---|
| §0 verify items | `TECH_STACK.md`, `decisions/RESEARCH_NOTES.md` | Session 1 plan lists verification results |
| §1–§4 vision/goals/decisions | `PROJECT_BRIEF.md`, `decisions/DECISIONS_AND_ASSUMPTIONS.md` | Review: no non-goal built |
| §5 stack/layout | `TECH_STACK.md`, `DIRECTORY_STRUCTURE.md` | `npm run build` + layout matches |
| §6 storage/data model | `backend/DATA_MODEL.md`, `backend/STORAGE_AND_FILESYSTEM.md` | FR-LIB-01…10 tests |
| §7 taste.md | `backend/STORAGE_AND_FILESYSTEM.md`, `backend/MCP_SPECIFICATION.md` | FR-LIB-04/05 tests |
| §8 features | This file FR-INGEST/ANALYSIS/AGENT/PRODUCT | Per-ID tests above |
| §9 MCP | `backend/MCP_SPECIFICATION.md`, `backend/MCP_TOOL_SCHEMAS.md` | FR-AGENT-01…09 tests |
| §10 dashboard | `frontend/*` | FR-UI-01…05 tests |
| §11 brand assets | `github/BRAND_ASSETS.md` | Session 3 asset checklist |
| §12 README | `github/README_SPECIFICATION.md` | Session 3 README review |
| §13 NFRs | `engineering/*` | NFR tests above |
| §14 sessions | `sessions/*` | Handoffs + completion criteria |
| §15 acceptance story | `engineering/ACCEPTANCE_CRITERIA.md` | 7-step story passes |
| §16 risks | `ARCHITECTURE.md` §Failure modes, `sessions/IMPLEMENTATION_ROADMAP.md` | Risk mitigations implemented |
| §17 roadmap | `PROJECT_BRIEF.md` §10 (explicitly NOT built) | Review: no roadmap feature in v1 |
