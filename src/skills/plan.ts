/** The plan shown to the user is deliberately in everyday language. */

export const EDIT_PLAN = {
  title: 'A good edit, in six plain steps',
  steps: [
    'Say what this film is about in one sentence.',
    'Decide how it should start and how it should end — calm and quiet usually wins.',
    'Pick the references you are borrowing from, and name exactly what you are borrowing.',
    'Describe the sound shape: where it is quiet, where it rises, and the silence before the last line.',
    'Choose one moment worth replaying — one surprise, not five.',
    'Check a draft against the reference before you render the final video.',
  ],
  hardRules: [
    'No AI-generated video clips. Build pictures from real footage plus HTML and animation.',
    'No purple-blue gradient blobs, neon glow everywhere, spinning 3D logos or generic centred slides.',
    'Use only media the user supplied or that you fetched with get_assets / get_audio_assets and can credit.',
    'Never invent facts, quotes or claims about the user’s brand.',
    'One idea per shot. At most two fonts plus one mono. One accent colour. Text must stay readable.',
    'Every cut lands on a word, a beat or a visual match — never an arbitrary time.',
    'The film ends quieter than it begins, with a two-beat silence before the final line.',
    'Lint, look at real still frames, measure the sound, then render. Report anything you could not verify.',
  ],
  order: [
    'get_taste_profile',
    'get_folder',
    'search_items / get_item',
    'get_item_audio on the reference',
    'get_skill("edit-workflow") and get_skill("sound-design")',
    'get_assets / get_audio_assets only if you need more media',
    'get_item_audio with compareWith on your draft',
  ],
} as const;
