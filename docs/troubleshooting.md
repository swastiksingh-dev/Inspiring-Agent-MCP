# Troubleshooting

Start with the health check — it separates "the server is down" from "the client config is wrong":

```bash
curl.exe -s http://127.0.0.1:4747/api/health
# {"ok":true,"version":"1.0.0","homeDir":"...","port":4747}
```

Use **`127.0.0.1`**, not `localhost`, in client configs: on this machine `localhost` resolves to IPv6 `::1` first while the server binds IPv4 only, causing timeouts or refusals.

---

## Port 4747 is busy

The port is fixed so agents always know where to connect. The server will **not** silently switch ports. If 4747 is occupied you see:

> Port 4747 on 127.0.0.1 is already in use. Stop the other process or free the port (e.g. 'netstat -ano | findstr :4747' on Windows, 'lsof -i :4747' on macOS/Linux), then start Inspiring Agent MCP again. The port is fixed at 4747 so agents always know where to connect.

Fix it:

```powershell
# Windows — find the process holding the port, then stop it
netstat -ano | findstr :4747
taskkill /PID <pid> /F
```

```bash
# macOS / Linux
lsof -i :4747
```

Then restart. Do not set `INSPIRING_AGENT_PORT` or `--port` to anything other than 4747 — an override is rejected with an explanation rather than being honoured.

If a hidden watchdog normally starts the server on this machine, stop that process and the port owner before restarting so you do not end up with two instances.

---

## The database is lost or corrupted

`index.db` is a rebuildable index — your files and `.item.json` sidecars are the real library. If the DB is deleted or corrupt:

1. Stop the server.
2. Delete or rename `index.db` (a fresh DB is migrated automatically at startup).
3. Start the server again.
4. In the dashboard, open **Settings → Danger zone → Rescan library** (or call `POST /api/rescan`).

Rescan walks `library/` and `inbox/`, reads every sidecar, and rebuilds folders, items, frames and search from disk. It returns `{ folders, items, durationMs }`. It never overwrites an existing `taste.md`.

If a rescan cannot recover what you need, restore the most recent backup from **Settings → Backup** instead. Backups contain the files, sidecars and `index.db` together. Restore requires explicit confirmation and validates zip entries before extracting.

---

## Key frames or contact sheets are missing / outdated

Existing references may have been analysed before the improved frame selection and readable contact sheets. The cache is regenerable:

```bash
# One item (use the item id from get_item / the dashboard URL)
npm run rebuild:sheets -- --item <id>

# Every existing video
npm run rebuild:sheets -- --all
```

This replaces only the `<file>.analysis/` cache — originals and sidecars are untouched. After rebuilding, `get_item_image` supports reading straight from the cache:

```text
get_item_image { "itemId": "...", "kind": "contactSheet" }                       # full storyboard
get_item_image { "itemId": "...", "kind": "frame", "atSec": 42 }                  # nearest key frame
get_item_image { "itemId": "...", "kind": "contactSheet", "startSec": 30, "endSec": 60 }  # time window
```

`startSec`/`endSec` composes a window from cached frames without re-running analysis. `endSec` must be greater than `startSec`; otherwise you get an actionable message with an example window.

---

## Analysis failed

A failed analysis never loses the item. The card shows **"Analysis failed"** with a **Retry** button.

- In the dashboard: open the item and choose **Retry analysis**.
- Via REST: `POST /api/items/:id/retry-analysis` → `{ jobId }`. Returns `409` if the job is already running.
- Via MCP: the tool tells you to retry, e.g. `"No sound report yet. Retry analysis for this item, then call again."`

The job queue retries automatically up to three times (5 s, then 30 s) and resumes `running` jobs after a crash. Timeout limits: 5 minutes for video, 60 s for image and PDF. Retry is idempotent — it overwrites artefacts atomically.

Common causes: a corrupt or unsupported file, a truncated download, or an ffmpeg error. A text file renamed to `.mp4` is saved as an item but analysis fails, which is expected. If ffmpeg itself is missing, see the ffmpeg note below.

---

## Link download failures

Links are downloaded with **yt-dlp on first use** into `<home>/tools/` (downloaded from the official GitHub release, atomically renamed, made executable on POSIX, and checked with `--version`). Nothing is bundled in the npm package and there is no automatic background update.

If the binary is missing or broken you see:

> The downloader needs updating. Click 'Update downloader' and try again.

Use **Settings → Update downloader** (or `POST /api/links/downloader/update`), then retry the link.

Known failures all offer a manual-upload fallback:

| Situation | Message |
|---|---|
| Private / login required | This video is private or requires login. Download it manually and upload the file instead. |
| Rate limit (429) | The site is rate-limiting downloads. Wait a minute and try again, or upload the file instead. |
| Removed / unavailable | This video was removed or is unavailable. Check the link, or upload the file instead. |
| Unsupported site | Only X/Twitter and YouTube links are supported in v1. Upload the file instead. |
| Timeout / network | Download timed out. Check your connection and try again, or upload the file instead. |

**No link failure should become a stack trace.** If you cannot download a video, download it in a browser and use the normal **Upload** button — that path is guaranteed. Progress streams through SSE (`link.progress`, `link.completed`, `link.failed`); closing the tab does not cancel the job. Link ingestion is disabled if `linksEnabled` is false in Settings.

Downloaded media is for your own reference use. You are responsible for platform terms and copyright.

---

## ffmpeg / ffprobe first use

`ffmpeg-static` and `ffprobe-static` ship with the app, so there is normally **nothing to install**. The analyser always uses those bundled binary paths, never a system `ffmpeg` on `PATH`.

If analysis reports a missing binary after a manual or unusual install, reinstall dependencies or rebuild the package; see [architecture.md](architecture.md) §5 for what the analyser expects. Do not point the app at an arbitrary system ffmpeg unless you know what you are doing.

---

## Optional earshot sound engine (human-only install)

The earshot engine is **optional**. All deterministic sound analysis, `sound_make`, `sound_kit`, `sound_measure`, `get_motion` and `check_my_edit` work without it.

- Status: `sound_ready {}`. If it is not installed, `installed: false`, `capabilityState: "venv_missing"` and a hint explains the gate.
- `sound_ready({ "install": true })` **only returns instructions** — it never runs pip/git and never downloads models. An agent cannot install software.

To install, a **local human** must do two things:

1. Set `INSPIRING_AGENT_ALLOW_EARSHOT_INSTALL=1` in the environment that starts the server (an agent cannot change a running server's environment).
2. Explicitly confirm from their own terminal. Only then may the pinned venv be created, from commit `7a7f7c5c70d4a763a1eca4b3666af7c77e313f97` into `<home>/tools/earshot-venv`.

Listening models (~1.1 GB download / ~2.2 GB disk) are **never** fetched automatically. If the venv exists but the weights do not, `capabilityState: "weights_missing_using_dsp_fallback"` — `sound_timeline`, `sound_profile` and `sound_critique` still return a working deterministic ffmpeg DSP report. That fallback is a feature, not a failure. You can point at models you fetched yourself with `EARSHOT_WEIGHTS_DIR`, and override the CLI location with `EARSHOT_BIN`.

`check_my_edit` does not need earshot: it uses the local analyser. `passed` means `blockers` is empty; treat it as a hard gate before rendering.

---

## Agent cannot connect

Work through this order:

1. **Health** — `curl.exe -s http://127.0.0.1:4747/api/health`. If it fails, start the server.
2. **Host** — use `127.0.0.1`, never `localhost` (IPv6 `::1` issue).
3. **OpenCode config shape** — on 2.3.2 servers live under `mcp.servers`. The older flat `mcp.<name>` shape fails silently. Verify with `opencode mcp list`.
4. **Claude Code** — verify with `claude mcp list` and `claude mcp get inspiring-agent`.
5. **Other clients** — their config shapes are marked unverified in [clients.md](clients.md); confirm against current vendor docs.
6. **Handshake** — ask the agent to call `get_taste_profile`. If that returns root taste and the folder tree, the link is good.

---

## npm warns about install scripts

npm 11.6+ may print `install-scripts  ... not yet covered by allowScripts` for
`better-sqlite3` and `ffmpeg-static` when installing the package. This is npm's
own approval system reading **your project's** `allowScripts` setting; it is not
an error and the install still succeeds. Run `npm install-scripts ls` to review,
and `npm install-scripts approve better-sqlite3 ffmpeg-static` in your project if
you want the warning gone. Verify the result with `npx @swastiksinghdev/inspiring-agent-mcp doctor`.
No binary is downloaded at app startup — only the approved install step fetches
the prebuilt SQLite binding and ffmpeg binary.

---

## Still stuck

Report the exact command you ran, the exact error text, your OS and Node version, and roughly how many items are in the library. Do not paste private `taste.md` contents or full URLs with tokens. The error text is designed to suggest the next action — include it verbatim.
