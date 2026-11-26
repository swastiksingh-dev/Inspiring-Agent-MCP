# Inspiring Agent MCP — Agent Documentation Pack

> **Give your AI agent taste.**
> This ZIP is **not the application**. It is the complete, implementation-ready
> documentation package that OpenCode (with free coding models) will use to
> build Inspiring Agent MCP in three sessions.

**Package version:** 1.0 · **Date:** 2026-11-26 · **Source PRD:** v1.0 final (included as `PRD.md`)

---

## What is in this ZIP?

```text
Inspiring-Agent-MCP-Agent-Pack.zip
├── README.md                  ← you are here (package guide)
├── AGENTS.md                  ← OpenCode entrypoint (auto-discovered)
├── opencode.json.example      ← copy-paste config snippet
├── PRD.md                     ← original PRD v1.0 final (source of truth)
└── .agents/                   ← the full documentation (38 files)
    ├── AGENTS.md              ← central operating manual for the coding agent
    ├── INDEX.md               ← map of every document + reading order
    ├── PROJECT_BRIEF.md       ← vision, users, goals, non-goals
    ├── PRODUCT_REQUIREMENTS.md← every PRD requirement, traceable
    ├── ARCHITECTURE.md        ← system design, boundaries, data flow
    ├── TECH_STACK.md          ← verified stack, versions, why each dep
    ├── DIRECTORY_STRUCTURE.md ← exact repo layout to create
    ├── backend/               ← server, REST, MCP, data, storage, media
    ├── frontend/              ← UI/UX, design system, motion, a11y
    ├── engineering/           ← security, perf, errors, tests, acceptance
    ├── sessions/              ← 3-session roadmap + starter prompts
    ├── github/                ← README spec, brand assets, release
    └── decisions/             ← locked decisions + research notes
```

## Install in 60 seconds

1. **Unzip** this pack into your new project root (the folder you will open in OpenCode).
   The root `AGENTS.md`, `opencode.json.example`, `PRD.md` and `.agents/` must sit at the project root.
2. **Copy the config:** `cp opencode.json.example opencode.json`
   (merge into an existing `opencode.json` instead of overwriting — see `.agents/AGENTS.md` §2).
3. **Open the project in OpenCode.** OpenCode auto-discovers the root `AGENTS.md`.
   That file instructs the agent to read `.agents/AGENTS.md` and follow the three-session roadmap.
   The `instructions` array in `opencode.json` additionally loads every `.agents/**/*.md` file.
4. **Paste the Session 1 starter prompt** from `.agents/sessions/SESSION_STARTER_PROMPTS.md`
   (also in `.agents/sessions/SESSION_1.md`). The agent does the rest.

> **Important honesty note:** OpenCode does **not** auto-load an arbitrary `.agents/` folder.
> It auto-loads `AGENTS.md` files and files listed in `opencode.json` → `instructions`.
> This pack uses both mechanisms. Do not delete the root `AGENTS.md` or the `instructions` array.
> Verified against https://opencode.ai/docs/instructions/ on 2026-11-26 — see
> `.agents/decisions/RESEARCH_NOTES.md`.

## How the build works

| Session | Goal | Doc |
|---|---|---|
| **1 — Foundation** | Backend, storage, MCP server, media analysis. No dashboard yet. | `.agents/sessions/SESSION_1.md` |
| **2 — Dashboard** | Full UI, design system, motion, responsive UX. | `.agents/sessions/SESSION_2.md` |
| **3 — Release** | Link downloads, packaging, README, security/perf review. | `.agents/sessions/SESSION_3.md` |

Each session ends with a handoff document (`docs/SESSION_N_HANDOFF.md` in the built repo).
The next session **must** read the previous handoff first.

## If you only read three files

1. `.agents/AGENTS.md` — how the coding agent must work.
2. `.agents/PRODUCT_REQUIREMENTS.md` — what must be built (traceable to the PRD).
3. `.agents/sessions/SESSION_1.md` — where to start.

## Conventions used in this pack

- **MUST / MUST NOT** = locked requirement. Changing it requires a new entry in
  `.agents/decisions/DECISIONS_AND_ASSUMPTIONS.md` and owner approval.
- **SHOULD** = strong recommendation; deviate only with a documented reason.
- **MAY** = optional.
- Every MCP tool, REST endpoint, table and screen is specified with inputs, outputs,
  errors and tests. If a detail is uncertain, the doc says so and gives a recommended decision
  instead of pretending it is verified.

## License

Documentation pack: MIT (same as the product). The original PRD is included for reference.
