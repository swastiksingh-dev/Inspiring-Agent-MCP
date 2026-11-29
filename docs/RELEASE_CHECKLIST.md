# Release checklist — v1.0.0

The release is **owner-run**. Coding agents prepare the repository and never
execute `npm publish` or create a GitHub release.

## 1. Preconditions (already done in the repository)

- [x] `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` are green.
- [x] CI runs on Node 22 and 24 with build before tests.
- [x] `npm pack --dry-run` contains `dist/cli.js`, `web/dist/index.html`,
      `editor-agent/`, `skills/bundled/`, `assets/fonts/`, `assets/brand/` and
      public docs, and excludes internal handoffs, `.agents/`, `node_modules/`,
      `.env*` and database files.
- [x] `package.json` declares `version: 1.0.0`, `bin: inspiring-agent`,
      `engines: node >=20`, repository, homepage, bugs and keywords.
- [x] `server.json` uses `io.github.swastiksingh-dev/inspiring-agent-mcp`.
- [x] Git tag `v1.0.0` exists locally and is pushed to `origin`.
- [x] GitHub repository description, topics and homepage are set.

## 2. Publish to npm (owner)

Run from the repository root:

```bash
cd "D:\Inspiring Agent MCP"
npm whoami                       # npm login first if this fails
npm pack --dry-run               # inspect the file list one last time
npm publish --access public
```

`prepack` runs `npm run build`, so the published tarball always contains a
fresh backend and dashboard. Do **not** add `--provenance` for a local publish:
OIDC provenance only works from the prepared GitHub Actions workflow.

v1.0.0 is published as the scoped package
`@swastiksinghdev/inspiring-agent-mcp` because the unscoped name was
unpublished recently and npm blocks republishing for 24 hours. Keep the README,
`server.json` and connect snippets on this exact name. If you reclaim the
unscoped name later, update all of them together in one change.

## 3. GitHub release (owner)

Create the release from the pushed `v1.0.0` tag. Suggested title:

```text
v1.0.0 — Give your AI agent taste
```

Use the `## [1.0.0]` section of `CHANGELOG.md` as the release body. Attach the
tarball produced by `npm pack` if desired. Set the repository social preview to
`assets/brand/social-preview.png` (if present).

Equivalent `gh` commands once the CLI is installed and authenticated:

```bash
gh release create v1.0.0 --title "v1.0.0 — Give your AI agent taste" --notes-file CHANGELOG.md
```

## 4. Post-release smoke test (owner, clean machine)

```bash
npx @swastiksinghdev/inspiring-agent-mcp --version
npx @swastiksinghdev/inspiring-agent-mcp doctor
npx @swastiksinghdev/inspiring-agent-mcp
# open http://localhost:4747 and complete the three-step onboarding
```

Verify: no visible `node.exe` console, dashboard on `127.0.0.1:4747`, and an
OpenCode MCP client lists 29 tools after `opencode mcp list`.

## 5. Troubleshooting a failed publish

- `ENEEDAUTH` → run `npm login` again.
- `E403` on an unscoped name → the name was registered; use a scoped package.
- `E404` from `npx` right after publishing → wait for registry propagation.
- Port 4747 busy on the clean machine → free it (`netstat -ano | findstr :4747`);
  the CLI never silently switches ports.
