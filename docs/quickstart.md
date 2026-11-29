# Quickstart

By the end of this guide you will have a private library of references on your own machine, an AI agent that can read your taste before it creates anything, and a review step where you approve what the agent saves. Nothing leaves your computer unless you ask it to (downloading a link, updating the downloader, or using a AI endpoint you configured yourself).

**In plain language:** you collect a few things you like, tell the library *why* you like them in a `taste.md` note, connect your agent once, and then just talk to your agent naturally. The agent reads your taste first, shows you a short plan, builds a draft from real assets, checks it against your references, and hands the result back to your Inbox for you to approve. You then tell the library which references actually helped.

Commands are secondary — do them only when they appear.

---

## Step 1 — Install and open the dashboard

One command starts everything. The first run creates your library folder (by default `~/InspiringAgent`, overridable with `INSPIRING_AGENT_HOME` or `--home`) and a root `taste.md`.

```bash
npx @swastiksinghdev/inspiring-agent-mcp
```

Open the dashboard at **http://127.0.0.1:4747**. The server is fixed to port 4747 on `127.0.0.1` so agents always know where to find it. If the port is busy you get a clear error — it will never silently switch. See [troubleshooting.md](troubleshooting.md) if that happens.

Check it is alive from a terminal:

```bash
curl.exe -s http://127.0.0.1:4747/api/health
# {"ok":true,"version":"1.0.0","homeDir":"...","port":4747}
```

> On this machine the library home is `D:\Inspiring-Labs`, stored in a pointer at `C:\Users\dell\.inspiring-agent\home.json`. Never move or delete that folder without an explicit instruction.

---

## Step 2 — Onboard (three steps, skippable)

The first-run wizard sets up your library. You can replay it later from Settings → "Replay onboarding".

1. **Name your first categories.** Pick starter packs (Launch Videos, UI Screens, Motion, Photography, Branding) or type your own. This creates real folders on disk, each with a `taste.md`.
2. **Upload your first reference.** Drag in a video, image, GIF, PDF or note. Add a one-line description — your agent will thank you, because many free models cannot see images and your words are the fallback. Analysis runs in the background; the card shimmers, then key frames and colours appear.
3. **Copy the connect snippet.** Choose your client and copy the config. Full, verified instructions are in [clients.md](clients.md).

Now open one of your folders and edit `taste.md`. Write *why* you like what's there, not just what it is:

```md
# Taste: Launch Videos

## What I like here
- Fast cuts in the first 5 seconds
- Oversized typography
- Clean transitions, one idea per shot
- Ends on a single logo in silence

## What I dislike
- Stock gradients and neon glow
- Long voiceovers

## Rules for the agent
- Ask which feeling I want before building
- Show me a short plan first

## Keywords
launch, saas, kinetic, minimal
```

`root → parent → child` taste is inherited automatically: every folder read returns all three levels, clearly labelled. That is what gives your agent *your* taste instead of generic taste.

---

## Step 3 — Connect your agent

Add Inspiring Agent MCP to your client using [clients.md](clients.md). In short:

- **OpenCode** — add an entry under `mcp.servers`, type `remote` with URL `http://127.0.0.1:4747/mcp`, or type `local` with the stdio command. Use `127.0.0.1`, not `localhost`.
- **Claude Code** — `claude mcp add --scope user inspiring-agent -- npx -y @swastiksinghdev/inspiring-agent-mcp --stdio`.
- Other clients — see the client-by-client guide; some formats are marked unverified.

Confirm the link by asking your agent:

> Use my taste profile, then list my folders.

It should call `get_taste_profile` first and return your root taste plus the folder tree. If it fails, check `/api/health` and the client notes in [clients.md](clients.md).

---

## Step 4 — Run the six-step director loop

This is the request that makes the whole setup worth it. In a **new chat** with your connected agent, say:

> Use my launch video references and make a new launch video for my app. Follow the director loop.

The agent loads the `use_my_taste` prompt and runs this sequence. **Before step 1 it asks which feeling you want** — calm and prestigious, punchy and urgent, warm and human, or mysterious. Measurements cannot tell you what a person feels, so answer plainly.

1. **`get_taste_profile`** — global taste and the folder tree with counts.
2. **`get_folder`** — the matching category, its inherited taste chain and item summaries.
3. **`get_item_image` / `get_item_audio`** — contact sheet, key frames and sound map for vision models; frame times and the plain-language sound report for text-only models.
4. **`get_edit_plan` + `get_motion` + skills** — a short human-readable plan, tested transitions tied to sound events, and craft guides. Licensed footage, sound, fonts and copy are fetched with `get_assets` / `get_audio_assets` before anything is drawn in code.
5. **Draft** from real footage and tested blocks. No AI-generated video clips; no gradient/neon/spinning-logo clichés; cuts on the measured beat; quiet ending.
6. **`check_my_edit`** — the final gate. It returns a fit scorecard with `score`, `passed`, `blockers`, `warnings` and `passedChecks`. `passed` means `blockers` is empty. Fix the top blocker and re-check; only then render.

Ask the agent to show you the plan before it builds. If it tries to render before the gate passes, remind it: *"Don't render until check_my_edit passes."*

Full parameter detail for every tool is in [tools.md](tools.md).

---

## Step 5 — Approve an Inbox item

When the agent saves its result (or any reference) with `save_item`, it lands in the **Inbox**, not in your library. You stay in control.

1. Open the **Inbox** in the dashboard (the badge shows the count).
2. Review the item: thumbnail, agent name, proposed folder, description.
3. Choose **Approve**, pick the folder, and the file moves into the library with its sidecar. Or **Edit** first, or **Reject** (moves it to trash, never a hard delete).
4. Keyboard shortcuts: `A` approve, `D` delete, `J`/`K` next/previous, `Enter` open. Bulk approve/reject is available too.

Auto-approve is **OFF by default**. Turning it on in Settings sends agent saves straight into a chosen folder — only do this if you are comfortable skipping the review step.

---

## Step 6 — Mark usage good

Open the reference you used and find the **Usage** panel. It shows "Used N times, M good". Each row is an agent read or a `log_usage` call with its purpose. Set the outcome to **good** (or **bad**) so the library learns which references actually helped. Agents can only set the purpose; only you can set the outcome.

That closes the loop: your taste note + your good/bad feedback shape what the agent does next time.

---

## What to try next

- Add a short **why I like it** to every item — it matters more than a long description.
- Put references into moodboards for a specific project and ask the agent to fetch the whole board in one call.
- Check the **Activity** feed to watch the agent read taste → folder → item in order.
- Create a backup from Settings before a big reorganisation. Restore and rescan are covered in [troubleshooting.md](troubleshooting.md).
