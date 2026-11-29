/** Tested copy patterns — words that read like a written edit, not generated filler. */
export interface TextAsset {
  id: string;
  title: string;
  mood: string;
  text: string;
  usage: string;
}

const TEXTS: TextAsset[] = [
  {
    id: 'one-word-question',
    title: 'One-word question',
    mood: 'provocation, curiosity, human',
    text: 'What if…',
    usage: 'One word per shot in the fast section. Place it away from the subject’s face.',
  },
  {
    id: 'proof-label',
    title: 'Proof label',
    mood: 'factual, technical, concrete',
    text: '\\ project-name \\',
    usage: 'Small mono label in the slower proof section. One label per shot.',
  },
  {
    id: 'closing-line',
    title: 'Closing line',
    mood: 'quiet, human, resolved',
    text: 'What we make of this moment.',
    usage: 'A single serif sentence on paper. Hold it, then let the mark land in near silence.',
  },
  {
    id: 'wordmark',
    title: 'Wordmark line',
    mood: 'brand, sign-off, calm',
    text: 'YOUR PRODUCT',
    usage: 'Wide uppercase display type. Use the user’s real logo when they supply one.',
  },
  {
    id: 'placeholder',
    title: 'Placeholder notice',
    mood: 'honest, safe',
    text: '[PLACEHOLDER — add your copy]',
    usage: 'Use when copy was not supplied. Never invent facts, quotes or statistics.',
  },
];

export function listTexts(query = ''): TextAsset[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return TEXTS;
  // Same AND-of-terms rule as listFonts: "quiet human" must match both words.
  return TEXTS.filter((entry) => {
    const haystack = `${entry.id} ${entry.title} ${entry.mood} ${entry.text} ${entry.usage}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}
