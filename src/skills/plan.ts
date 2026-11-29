/** The plan shown to the user is deliberately in everyday language. */

/**
 * Frozen scorecard shape shared by Agent 3 (computes it in
 * src/analysis/sound-report.ts) and Agent 6 (wires it into check_my_edit).
 * Do not add fields — this shape is part of the cross-agent contract.
 */
export interface FitScorecard {
  /** 0..100 */
  score: number;
  /** blockers.length === 0 */
  passed: boolean;
  blockers: string[];
  warnings: string[];
  passedChecks: string[];
}

export type FitAxisId = 'pacing' | 'palette' | 'motionEnergy' | 'deadHold';
export type FitCategory = 'passed' | 'warning' | 'blocked';

/** One verdict per axis, written in plain language. */
export interface FitAxisResult {
  axis: FitAxisId;
  category: FitCategory;
  note: string;
}

export interface FitAxisRule {
  id: FitAxisId;
  label: string;
  /** Weights total 100 so the score stays inside 0..100. */
  weight: number;
  /** Only frozen field names are read; no new fields are invented here. */
  reads: string[];
  thresholds: Record<string, number>;
  passedNote: string;
  warningNote: string;
  blockerNote: string;
}

/**
 * The four-axis visual fit rubric. This is the single source of truth for
 * thresholds and note classification. Agent 3 performs the measurement;
 * this module only defines what the measurements mean.
 */
export const VISUAL_FIT_RUBRIC = {
  version: 1,
  passRule: 'passed = blockers.length === 0',
  scoreRule:
    'Each axis contributes its full weight when passed, half when warned and zero when blocked. The four weights total 100.',
  informationalNeverBlocker: true,
  axes: [
    {
      id: 'pacing',
      label: 'Pacing / Cut Density',
      weight: 30,
      reads: ['visualDna.medianCutLengthSec', 'cutGrid[].sec', 'cutGrid[].strength', 'cutGrid[].kind'],
      thresholds: {
        // ratio = draft median cut length / reference median cut length.
        ratioBlockerHigh: 2,
        ratioBlockerLow: 0.5,
        ratioWarningHigh: 1.5,
        ratioWarningLow: 0.67,
        // Fraction of draft cuts inside this window of a cutGrid beat.
        beatWindowSec: 0.12,
        beatHitFloor: 0.6,
      },
      passedNote: 'Cut density is close to the reference — no large difference found.',
      warningNote:
        'Cut density drifts from the reference, or too many cuts miss the beat grid. Tighten the rhythm.',
      blockerNote:
        'Pacing is far from the reference (median cut length over 2x or under 0.5x). Re-cut to the reference beat grid.',
    },
    {
      id: 'palette',
      label: 'Luminance & Palette Match',
      weight: 25,
      reads: ['visualDna.palette', 'visualDna.aspectRatios'],
      thresholds: {
        // Mean per-channel distance of the two palettes, normalised to 0..1.
        paletteDistanceWarning: 0.18,
        paletteDistanceBlocker: 0.3,
        // Absolute difference of relative luminance derived from each palette.
        luminanceDeltaWarning: 0.1,
        luminanceDeltaBlocker: 0.2,
      },
      passedNote: 'Palette and overall luminance sit close to the reference — no large difference found.',
      warningNote: 'Colours or brightness drift from the reference palette. Re-grade with the shared look.',
      blockerNote:
        'Palette or luminance is far from the reference (distance over 0.30 or luminance delta over 0.20). Re-grade before rendering.',
    },
    {
      id: 'motionEnergy',
      label: 'Motion Energy Continuity',
      weight: 25,
      reads: ['motionCurve[].level', 'motionCurve[].fromSec', 'motionCurve[].toSec', 'motionPeaks'],
      thresholds: {
        // Share of runtime where draft and reference levels are more than one step apart.
        levelMismatchWarning: 0.15,
        levelMismatchBlocker: 0.35,
        // Seconds of tolerance when matching motionPeaks.
        peakWindowSec: 0.3,
        peakMatchFloor: 0.5,
      },
      passedNote:
        'Motion energy rises and settles in the same places as the reference — no large difference found.',
      warningNote:
        'Motion energy drifts from the reference curve, or its peaks do not line up. Match the energy shape, not just the cuts.',
      blockerNote:
        'Motion energy opposes the reference for over 35% of the runtime. Re-time the movement to the reference curve.',
    },
    {
      id: 'deadHold',
      label: 'Dead-Hold Detection (static freezes > 2.2 s)',
      weight: 20,
      reads: ['motionCurve[].level', 'motionCurve[].fromSec', 'motionCurve[].toSec'],
      thresholds: {
        deadHoldSec: 2.2,
        blockerHoldSec: 3.5,
      },
      passedNote: 'No static freeze longer than 2.2 s was found.',
      warningNote:
        'One low-motion hold lasts longer than 2.2 s. Shorten it or give it a deliberate reason (a silence or a held line).',
      blockerNote:
        'A static freeze lasts longer than 3.5 s outside an intentional quiet hold. Add movement or cut away.',
    },
  ] as FitAxisRule[],
};

/** Phrases that describe an acceptable outcome can never be a blocker. */
const INFORMATIONAL_NOTE =
  /no large difference|close to the reference|matches the reference|keep it|no dead hold|looks fine/i;

export function isInformationalNote(note: string): boolean {
  return INFORMATIONAL_NOTE.test(note);
}

/**
 * Build the frozen scorecard from one result per axis. Callers never write the
 * arrays by hand, which makes it impossible for an informational note to end up
 * in `blockers`, and keeps `passed` exactly equal to `blockers.length === 0`.
 */
export function assembleFitScorecard(results: readonly FitAxisResult[]): FitScorecard {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const passedChecks: string[] = [];
  let score = 0;

  const seen = new Set<FitAxisId>();
  for (const result of results) {
    const note = result.note.trim();
    if (!note || seen.has(result.axis)) continue;
    seen.add(result.axis);
    const rule = VISUAL_FIT_RUBRIC.axes.find((axis) => axis.id === result.axis);
    // Downgrade a mislabelled informational note rather than letting it block a render.
    const category: FitCategory =
      result.category === 'blocked' && isInformationalNote(note) ? 'warning' : result.category;
    if (category === 'blocked') {
      blockers.push(note);
    } else if (category === 'warning') {
      warnings.push(note);
      score += (rule?.weight ?? 0) / 2;
    } else {
      passedChecks.push(note);
      score += rule?.weight ?? 0;
    }
  }

  // An unmeasured axis is an honest warning, not a silent pass.
  for (const axis of VISUAL_FIT_RUBRIC.axes) {
    if (!seen.has(axis.id)) {
      warnings.push(`No measurement was available for ${axis.label}; treat this axis as unverified.`);
    }
  }

  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    passed: blockers.length === 0,
    blockers,
    warnings,
    passedChecks,
  };
}

/** Shared by MCP and the in-app AI; tool names follow the frozen mapping. */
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
    note: 'Ask the user in plain language which feeling they want. In-app agents present the four options as a question card; MCP agents ask in chat. Never guess a feeling from numbers alone — and do not call a tool to guess it.',
  },
  soundToPicture: [
    { sound: 'quiet open', picture: 'Near-still image, one mark, slow breath, no effect.' },
    { sound: 'beat or hit', picture: 'Word appears on that frame; a short flash peaks on the cut.' },
    { sound: 'rising pulse', picture: 'Shorter cuts, tighter type, one whip blur on the energy carry.' },
    { sound: 'warmer drop', picture: 'Longer shots, slow push, small mono labels, more space.' },
    { sound: 'silence', picture: 'Stop moving. Paper texture or a held frame.' },
    { sound: 'quiet finish', picture: 'The mark lands, then holds. No end crawl.' },
  ],
  /** Mode-neutral sequence. Exact tool names live in mcpTools / inAppTools below. */
  order: [
    'Read the taste profile and the relevant folder.',
    'Ask the user which feeling they want.',
    'Inspect the reference frames and sound map.',
    'Plan with real assets and tested blocks.',
    'Build a draft and measure it against the reference.',
    'Only render after the fit check passes.',
  ],
  /** Use these only when running as an MCP client. */
  mcpTools: [
    { name: 'get_taste_profile', call: 'get_taste_profile()', use: 'Read the global taste profile first.' },
    { name: 'get_folder', call: 'get_folder({ path })', use: 'Get inherited root → parent → child taste and item summaries.' },
    { name: 'get_item_audio', call: 'get_item_audio({ itemId, compareWith })', use: 'Measure the reference and compare your draft before rendering.' },
  ],
  /** Use these only when running as the in-app AI. */
  inAppTools: [
    { name: 'get_library_map', call: 'get_library_map()', use: 'Map the library and find candidate folders first.' },
    { name: 'get_folder_taste', call: 'get_folder_taste({ folderId })', use: 'Get the inherited taste chain for the chosen folder.' },
    { name: 'get_item_audio', call: 'get_item_audio({ itemId })', use: 'Read the reference sound report; the chat panel measures drafts for you.' },
  ],
  toolModeRule:
    'MCP clients use mcpTools; the in-app AI uses inAppTools. Never call get_library_map over MCP. ask_question is an in-app question card, not a tool any agent calls.',
  visualFit: {
    scorecardShape: '{ score: 0..100, passed, blockers[], warnings[], passedChecks[] }',
    passRule:
      'passed = blockers.length === 0. Informational notes such as "no large difference found" belong in passedChecks or warnings, never blockers.',
    rubric: 'Read the visual-fit-rubric skill for the four axes and their exact thresholds.',
  },
} as const;
