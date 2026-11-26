# Engineering — Testing Strategy

> **Purpose:** what to test, where, and what "done" means. **Rule:** never claim tests pass
> without running them. Paste actual commands + results into every handoff.
> **Requirements:** NFR-QUAL-01, NFR-COMPAT-01.

## 1. Test layers

| Layer | Tool | Location | What it proves |
|---|---|---|---|
| Unit | Vitest | `test/unit/` | `core/`, `db/`, `paths`, `validate`, taste inheritance, slugify, pagination, error mapping |
| Integration | Vitest + MCP SDK client | `test/integration/` | Real server (ephemeral port, temp home): every REST route, every MCP tool/resource/prompt, SSE events, upload→analysis→search, backup→restore, rescan |
| E2E | Playwright | `test/e2e/` | Real browser + real server: onboarding, create folder, upload, edit taste.md, approve inbox (Session 2) |
| Manual | Owner + agent | — | 7-step acceptance story (ACCEPTANCE_CRITERIA.md), visual/motion review, stress test |

## 2. Fixtures (`test/fixtures/` — small, committed)

- `sample.mp4` (≤ 5 s, 320×180, with a scene cut) — video analysis + MCP image tests.
- `sample.jpg`, `sample.gif` (3 frames), `sample.pdf` (2 pages), `sample.md` — per-type analysis.
- `corrupt.mp4` (text file with .mp4 extension) — analysis-failure path.
- Fixtures MUST be tiny (< 1 MB total). Generate with ffmpeg/sharp in a setup script if needed;
  never commit large binaries.

## 3. Integration harness (Session 1 — build this first)

```text
beforeAll: create temp homeDir → createApp({ config: testConfig, … }) → listen(port 0)
           → MCP Client + StreamableHTTPClientTransport(http://127.0.0.1:<port>/mcp)
each test:  use isolated subfolder or clean DB rows (no cross-test pollution)
afterAll:   close client + server + DB, delete temp homeDir
```

- **MCP coverage (mandatory):** initialize (assert instructions text) → all 14 tools →
  all 3 resources → `use_my_taste` prompt → Inbox routing → usage logging → pagination
  bounds → error suggestions. A tool without a test is not done.
- **REST coverage:** every endpoint in REST_API_SPEC.md at least once (happy + one error case).
- **SSE:** open `/api/events`, mutate, assert event within 2 s.
- **Security:** the 7 tests in SECURITY.md §5 run here.

## 4. Coverage & quality gates

- **Coverage:** ≥ 80% on `src/core/` + `src/mcp/` (Vitest `--coverage`). Other modules:
  cover the happy path + failure paths; 100% is not required.
- **Gates (CI + pre-handoff):** `npm run lint` (0 errors) · `npm run typecheck` (0 errors) ·
  `npm test` (all green) · `npm run format -- --check` (clean). Any red gate = session not done.
- **TypeScript:** strict mode; `no-explicit-any` is an error. An `any` with a comment
  explaining why is allowed (NFR-QUAL-01) — prefer `unknown` + narrowing.

## 5. CI (GitHub Actions — `.github/workflows/ci.yml`)

- **Session 1:** Linux job (Node 20 + Node 22): install → lint → typecheck → unit + integration.
- **Session 3:** matrix Linux/macOS/Windows (NFR-COMPAT-01). Windows job MUST run the
  path/traversal + file-locking tests. Playwright browsers installed in CI only.
- CI must be green before release. Record CI run URLs in the Session 3 handoff.

## 6. What "done" means per session

- **Session 1:** all unit + integration tests green; MCP client test calls every tool;
  handoff lists exact commands + outputs. (Full criteria: `sessions/SESSION_1.md`.)
- **Session 2:** Playwright suite green; Lighthouse a11y ≥ 90; keyboard + reduced-motion
  checklists pass; screenshots in handoff. (`sessions/SESSION_2.md`.)
- **Session 3:** full suite + clean-install tarball test + 7-step story + stress test.
  (`sessions/SESSION_3.md`, `ACCEPTANCE_CRITERIA.md`.)
