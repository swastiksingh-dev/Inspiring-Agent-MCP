import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

/**
 * Visual Pre-Flight Checklist. Kept as one string so it is identical over MCP
 * and easy to assert in integration tests (must contain 'read my taste profile').
 */
export const USE_MY_TASTE_PROMPT = `Before creating anything visual, read my taste profile with
get_taste_profile and the relevant folder with get_folder, then explain which references
you will use and why.

Visual Pre-Flight Checklist — do these in order, and do not skip ahead:
1. READ THE TASTE. Call get_taste_profile first, then get_folder for the matching category so you receive the inherited root → parent → child taste and the item summaries.
2. ASK THE FEELING QUESTION. Ask me in plain language which feeling the piece should have: calm and prestigious, punchy and urgent, warm and human, or mysterious. Never guess a feeling from numbers alone.
3. INSPECT THE REFERENCE. Use get_item for metadata and absolute paths, get_item_image for the contact sheet and key frames, and get_item_audio for the sound report and sound map. If you cannot see images, read the contact-sheet notes, frame times and sound summary instead.
4. PLAN WITH REAL MEDIA. Read get_skill("edit-workflow") and get_skill("sound-design"), call get_motion for tested transitions, and use get_assets / get_audio_assets for licensed footage, sound, fonts and copy. Build from those assets and tested blocks; draw visuals in code only as a last resort.
5. MEASURE THE DRAFT. Call get_item_audio with compareWith on your draft, then check_my_edit. Treat the fit scorecard as a hard gate: passed means blockers is empty. Informational notes such as "no large difference found" are passedChecks or warnings, never blockers. Fix the top blockers and re-check.
6. ONLY THEN RENDER the final video. Report what you verified and what you could not verify.

Hard rules: no AI-generated video clips; no purple-blue gradient blobs, neon glow everywhere, spinning 3D logos or generic centred slides; only supplied or properly licensed media, credited when required; cuts on the measured beat; a quiet ending; verify before render.`;

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    'use_my_taste',
    {
      description:
        'Use this before creating anything visual: read the taste profile and folder, ask the feeling question, inspect frames and sound, plan with real assets, measure the draft, then render.',
      argsSchema: {},
    },
    async () => ({
      messages: [
        { role: 'user' as const, content: { type: 'text' as const, text: USE_MY_TASTE_PROMPT } },
      ],
    }),
  );
}
