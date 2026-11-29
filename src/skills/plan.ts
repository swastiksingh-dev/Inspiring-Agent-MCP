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
    'No AI-generated video clips. Use real footage, free licensed assets and tested blocks first; draw visuals in code only as a last resort.',
    'No purple-blue gradient blobs, neon glow everywhere, spinning 3D logos or generic centred slides.',
    'Use only media the user supplied or that you fetched with get_assets / get_audio_assets and can credit.',
    'Never invent facts, quotes or claims about the user’s brand.',
    'One idea per shot. At most two fonts plus one mono. One accent colour. Text must stay readable.',
    'Every cut lands on a word, a beat or a visual match — never an arbitrary time.',
    'The film ends quieter than it begins, with a two-beat silence before the final line.',
    'Lint, look at real still frames, measure the sound, then render. Report anything you could not verify.',
  ],
  feelingQuestion: {
    question: 'Before I build: what should this film feel like?',
    options: [
      'Calm and prestigious — quiet, spacious, expensive',
      'Punchy and urgent — fast, loud, relentless',
      'Warm and human — emotional, personal, cinematic',
      'Mysterious — slow reveal, tension then release',
    ],
    note: 'Ask the user with ask_question. Their answer decides shot length, motion and sound — never guess a feeling from numbers alone.',
  },
  soundToPicture: [
    { sound: 'quiet open', picture: 'Near-still image, one mark, slow breath, no effect.' },
    { sound: 'beat or hit', picture: 'Word appears on that frame; a short flash peaks on the cut.' },
    { sound: 'rising pulse', picture: 'Shorter cuts, tighter type, one whip blur on the energy carry.' },
    { sound: 'warmer drop', picture: 'Longer shots, slow push, small mono labels, more space.' },
    { sound: 'silence', picture: 'Stop moving. Paper texture or a held frame.' },
    { sound: 'quiet finish', picture: 'The mark lands, then holds. No end crawl.' },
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
