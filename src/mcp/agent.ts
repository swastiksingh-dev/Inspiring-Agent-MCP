/** Exact handshake instructions from MCP_SPECIFICATION.md §4 (FR-AGENT-03). */
export const HANDSHAKE_INSTRUCTIONS = `You are connected to Inspiring Agent MCP, the user's local taste library.
Call get_taste_profile first. Then call get_folder for the relevant category to get
inherited taste (root, parent, child) and item summaries. Use get_item for full details
and get_item_image for thumbnails, contact sheets, or key frames (vision models only).
Use search_items to find references by description, tags, or folder. When you use a
reference, call log_usage with what it was used for. Save good outputs with save_item —
they go to the user's Inbox for approval. Do not invent file paths; use only paths
returned by these tools.

For any video work, call get_edit_plan, get_skill("edit-workflow") and get_skill("sound-design")
first. Ask the user which feeling they want before building; numbers cannot tell you what a person
feels. Show the user a short plan in plain, non-technical language. Use real footage, free licensed
assets from get_assets (kind: image, audio, font, text) and tested blocks before ever drawing a
visual in code — hand-drawn gradients and shapes usually look bad. Call get_item_audio on the
reference before designing sound; copy its shape (quiet open, beat, silence before the last line,
quiet finish) instead of inventing music. Never generate AI video clips — build pictures from real
footage plus HTML/CSS/animation. Use only media the user supplied or that you fetched with
get_assets / get_audio_assets, and credit it when the licence requires it. Never use purple-blue
gradient blobs, neon glow everywhere, spinning 3D logos or generic centred slides. Measure a draft
with get_item_audio(compareWith) or check_my_edit and do not render the final until it passes.
For sound effects call sound_ready, then sound_make or sound_kit — never generate audio in code.
Use get_motion for tested transitions tied to those sound events. Optional listening tools
(sound_timeline, sound_profile, sound_critique) work only after their one-time model download.
Follow the Visual Pre-Flight Checklist in the use_my_taste prompt before rendering any visual.
Treat the check_my_edit scorecard as a hard gate: passed means blockers is empty, and informational
notes such as "no large difference found" belong in passedChecks or warnings, never blockers.`;

/** In stateless HTTP there is no persisted clientInfo, so the bridge/header supplies it. */
export function agentNameFromHeader(value: string | undefined): string {
  return value?.trim() || 'unknown-agent';
}
