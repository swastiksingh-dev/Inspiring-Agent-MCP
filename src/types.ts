/** Shared domain types for Inspiring Agent MCP. */

export type ItemType = 'video' | 'image' | 'gif' | 'pdf' | 'note' | 'link';
export type ItemStatus = 'approved' | 'inbox';
export type AnalysisStatus = 'pending' | 'running' | 'done' | 'failed';
export type Outcome = 'unknown' | 'good' | 'bad';

export interface AppErrorDetails {
  suggestions?: string[];
  field?: string;
  [key: string]: unknown;
}

/** Application error with a stable REST code and HTTP status. */
export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: AppErrorDetails;

  constructor(code: string, status: number, message: string, details?: AppErrorDetails) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** Minimal event sink so core/ never imports the HTTP layer (ARCHITECTURE §2). */
export interface EventSink {
  emit(type: string, payload: Record<string, unknown>): void;
}

export interface Config {
  homeDir: string;
  libraryDir: string;
  inboxDir: string;
  trashDir: string;
  backupsDir: string;
  toolsDir: string;
  port: number;
  host: string;
  logLevel: string;
  uploadLimitBytes: number;
  isDev: boolean;
}

export interface Folder {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  path: string;
  emoji: string | null;
  color: string | null;
  sortOrder: number;
  agentCreated: boolean;
  trashed: boolean;
  createdAt: string;
  updatedAt: string;
  itemCount?: number;
  childCount?: number;
}

export interface Item {
  id: string;
  folderId: string | null;
  type: ItemType;
  title: string;
  description: string;
  whyILike: string;
  tags: string[];
  rating: number | null;
  sourceUrl: string | null;
  filePath: string | null;
  status: ItemStatus;
  createdBy: 'user' | 'agent';
  agentName: string | null;
  agentWritten: boolean;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  dominantColors: string[];
  analysisStatus: AnalysisStatus;
  analysisError: string | null;
  trashed: boolean;
  createdAt: string;
  updatedAt: string;
  originalName?: string | null;
  folderPath?: string | null;
  comments: AiComment[];
}

/** A timestamp-anchored note on an item. AI-written comments are labelled in the UI. */
export interface AiComment {
  id: string;
  author: string;
  authorType: 'user' | 'ai';
  text: string;
  timestampSec?: number | null;
  createdAt: string;
}

export interface AiChatMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: AiToolCall[];
  toolName?: string;
  toolCallId?: string;
}

export interface AiToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface AiSettings {
  protocol: 'openai' | 'anthropic';
  baseUrl: string;
  model: string;
  supportsImages: boolean;
  timeoutMs: number;
  allowPrivate: boolean;
  autoCompact: boolean;
  maxContextMessages: number;
  agentSteps: number;
  configured: boolean;
  keyMasked: string | null;
}

export interface AiProposal {
  kind: 'taste' | 'item' | 'tags' | 'comment' | 'note';
  title: string;
  before?: string;
  after?: string;
  payload: Record<string, unknown>;
}

/** Why a key frame was kept: a visual cut, a sound change, or a coverage checkpoint. */
export type FrameReason = 'cut' | 'beat' | 'checkpoint';

export interface ItemFrame {
  id: string;
  itemId: string;
  frameIndex: number;
  timestampSec: number;
  filePath: string;
  isSceneCut: boolean;
}

export interface Moodboard {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  itemCount?: number;
}

export interface MoodboardItem {
  itemId: string;
  note: string;
  sortOrder: number;
  title?: string;
  type?: ItemType;
  thumbnailPath?: string | null;
  filePath?: string | null;
}

export interface UsageRow {
  id: string;
  itemId: string;
  agentName: string;
  purpose: string;
  outcome: Outcome;
  createdAt: string;
}

export interface UsageStats {
  total: number;
  good: number;
  bad: number;
}

export interface AnalysisJob {
  id: string;
  itemId: string;
  kind: string;
  status: AnalysisStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Deterministic sound report for a video. No model involved. */
export interface AudioAnalysis {
  hasAudio: boolean;
  codec: string | null;
  channels: number | null;
  sampleRate: number | null;
  durationSec: number | null;
  meanDb: number | null;
  maxDb: number | null;
  silenceRatio: number;
  silences: Array<{ start: number; end: number }>;
  timeline: Array<{ time: number; rmsDb: number }>;
  peaks: number[];
  estimatedBpm: number | null;
  character: string;
  summary: string;
  warnings: string[];
  analyzedAt: string;
}

export interface AnalysisJson {
  durationSec?: number;
  width?: number;
  height?: number;
  fps?: number;
  sceneTimestamps: number[];
  dominantColors: string[];
  /** One entry per stored frame, in frame order — survives rescan. */
  frameReasons?: Array<{ time: number; reason: FrameReason }>;
  pageCount?: number;
  audioPeaks?: number[];
  audio?: AudioAnalysis;
  analyzedAt: string;
  toolVersions: { ffmpeg?: string; sharp?: string };
  [key: string]: unknown;
}

export interface Settings {
  libraryLocation: string;
  uploadLimitMb: number;
  autoApprove: boolean;
  autoApproveFolderId: string | null;
  theme: 'dark' | 'light';
  reducedMotion: boolean;
  analysisConcurrency: number;
  hideAgentBadge: boolean;
  linksEnabled: boolean;
  aiProtocol: 'openai' | 'anthropic';
  aiBaseUrl: string;
  aiModel: string;
  aiSupportsImages: boolean;
  aiTimeoutMs: number;
  aiAllowPrivate: boolean;
  aiAutoCompact: boolean;
  aiMaxContextMessages: number;
  aiAgentSteps: number;
}

export interface CoreContext {
  db: import('better-sqlite3').Database;
  config: Config;
  events: EventSink;
}

export interface TasteLevel {
  level: 'root' | 'parent' | 'child';
  path: string;
  content: string;
}

export interface ItemSummary {
  id: string;
  folderId: string | null;
  type: ItemType;
  title: string;
  description: string;
  tags: string[];
  rating: number | null;
  status: ItemStatus;
  createdBy: 'user' | 'agent';
  agentName: string | null;
  sourceUrl: string | null;
  thumbnailPath: string | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  dominantColors: string[];
  analysisStatus: AnalysisStatus;
  createdAt: string;
  updatedAt: string;
}
