import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from '../types.js';

/** Curated, locally bundled fonts. No account, no network, no guessing at names. */
export interface FontAsset {
  family: string;
  kind: 'serif' | 'sans' | 'mono';
  mood: string;
  description: string;
  sample: string;
  weights: number[];
  files: string[];
  css: string;
  licensePath: string;
  pairsWith: string[];
}

const FONT_DIR = fileURLToPath(new URL('../../assets/fonts/', import.meta.url));
/** Portable path written into CSS and results — relative to a project root, never this host's disk. */
const PORTABLE_FONT_DIR = 'assets/fonts';

interface Definition {
  family: string;
  kind: FontAsset['kind'];
  mood: string;
  description: string;
  sample: string;
  pairsWith: string[];
}

const DEFINITIONS: Definition[] = [
  {
    family: 'Newsreader',
    kind: 'serif',
    mood: 'editorial, human, warm, quiet',
    description: 'A warm book serif for human thoughts, questions and the closing line.',
    sample: 'What we make of this moment.',
    pairsWith: ['Geist Mono', 'Inter'],
  },
  {
    family: 'Archivo',
    kind: 'sans',
    mood: 'bold, modern, product, confident',
    description: 'A wide geometric grotesque for wordmarks and display labels.',
    sample: 'YOUR PRODUCT',
    pairsWith: ['JetBrains Mono'],
  },
  {
    family: 'Inter',
    kind: 'sans',
    mood: 'calm, neutral, readable, technical',
    description: 'Quiet body text and interface labels; safe on any background.',
    sample: 'Clean, precise, understated.',
    pairsWith: ['Newsreader', 'Geist Mono'],
  },
  {
    family: 'Geist Mono',
    kind: 'mono',
    mood: 'technical, system, precise, dashboard',
    description: 'Small technical labels and numbers. Matches the dashboard identity.',
    sample: '\\ project-name \\',
    pairsWith: ['Newsreader', 'Inter'],
  },
  {
    family: 'JetBrains Mono',
    kind: 'mono',
    mood: 'code, engineering, factual',
    description: 'For labels that should read like a specification rather than a headline.',
    sample: 'BUILD 1.0.0 / 00:12',
    pairsWith: ['Archivo'],
  },
];

const slug = (family: string): string => family.toLowerCase().replace(/\s+/g, '-');

/** List fonts, optionally filtered by a plain-language query ("warm serif", "mono label"). */
export async function listFonts(query = ''): Promise<FontAsset[]> {
  const needle = query.trim().toLowerCase();
  const result: FontAsset[] = [];
  for (const definition of DEFINITIONS) {
    const files: string[] = [];
    const weights: number[] = [];
    const familySlug = slug(definition.family);
    for (const weight of [400, 500, 600, 700]) {
      const fileName = `${familySlug}-${weight}.woff2`;
      const file = path.join(FONT_DIR, fileName);
      try {
        await fs.access(file);
      } catch {
        // A missing bundled file is a packaging error, not a reason to hide a font.
        throw new AppError(
          'INTERNAL',
          500,
          `Bundled font file is missing: ${PORTABLE_FONT_DIR}/${fileName} (${definition.family} ${weight}). Restore the font bundle before requesting fonts.`,
        );
      }
      files.push(file);
      weights.push(weight);
    }
    const licenseName = `${familySlug}-LICENSE.txt`;
    try {
      await fs.access(path.join(FONT_DIR, licenseName));
    } catch {
      throw new AppError(
        'INTERNAL',
        500,
        `Bundled font licence is missing: ${PORTABLE_FONT_DIR}/${licenseName} (${definition.family}). Restore the font bundle before requesting fonts.`,
      );
    }
    result.push({
      ...definition,
      weights,
      // `files` are real local paths so a human can copy them; CSS/ licence use portable paths.
      files,
      css: weights
        .map(
          (weight) =>
            `@font-face { font-family: '${definition.family}'; font-style: normal; font-weight: ${weight}; src: url('./${PORTABLE_FONT_DIR}/${familySlug}-${weight}.woff2') format('woff2'); font-display: swap; }`,
        )
        .join('\n'),
      licensePath: `${PORTABLE_FONT_DIR}/${licenseName}`,
    });
  }
  if (!needle) return result;
  const terms = needle.split(/\s+/).filter(Boolean);
  return result.filter((font) => {
    const haystack = `${font.family} ${font.kind} ${font.mood} ${font.description}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export async function getFont(family: string): Promise<FontAsset> {
  const found = (await listFonts()).find(
    (font) => font.family.toLowerCase() === family.trim().toLowerCase(),
  );
  if (!found) {
    throw new AppError(
      'NOT_FOUND',
      404,
      `Font '${family}' is not in the bundled library. Use a family from get_assets(kind:'font').`,
    );
  }
  return found;
}
