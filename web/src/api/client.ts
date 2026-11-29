/** Typed REST client — mirrors backend/REST_API_SPEC.md exactly. Base: /api. */

export interface ApiProblem {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, unknown>;
  constructor(problem: ApiProblem, status: number) {
    super(problem.message);
    this.name = 'ApiError';
    this.code = problem.code;
    this.status = status;
    this.details = problem.details;
  }
}

export type ItemType = 'video' | 'image' | 'gif' | 'pdf' | 'note' | 'link';
export type ItemStatus = 'approved' | 'inbox';
export type AnalysisStatus = 'pending' | 'running' | 'done' | 'failed';
export type Outcome = 'unknown' | 'good' | 'bad';

export interface Health {
  ok: boolean;
  version: string;
  homeDir: string;
  port: number;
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
  itemCount: number;
  childCount: number;
  createdAt: string;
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
export interface AiComment {
  id: string;
  author: string;
  authorType: 'user' | 'ai';
  text: string;
  timestampSec?: number | null;
  createdAt: string;
}
export interface AudioAnalysis {
  hasAudio: boolean;
  summary: string;
  warnings: string[];
  peakMoments: number[];
  estimatedBpm: number | null;
  timeline: Array<{ time: number; rmsDb: number }>;
  silences: Array<{ start: number; end: number }>;
  meanDb: number | null;
  maxDb: number | null;
  channels: number | null;
  sampleRate: number | null;
}

export interface ItemFrame {
  index: number;
  timestampSec: number;
  filePath: string;
  isSceneCut: boolean;
}
export interface ItemDetail extends ItemSummary {
  whyILike: string;
  sourceUrl: string | null;
  filePath: string | null;
  sizeBytes: number | null;
  agentWritten: boolean;
  comments: AiComment[];
  analysisError: string | null;
  frames: ItemFrame[];
  contactSheetPath: string | null;
  soundMapPath: string | null;
  audio: AudioAnalysis | null;
  analysis: Record<string, unknown> | null;
  usage: { total: number; good: number; bad: number };
  folderPath: string | null;
}
export interface TasteFile {
  content: string;
  updatedAt: string;
}
export interface Moodboard {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  itemCount: number;
}
export interface MoodboardDetail extends Moodboard {
  items: Array<{
    itemId: string;
    note: string;
    sortOrder: number;
    title?: string;
    type?: ItemType;
    thumbnailPath?: string | null;
  }>;
}
export interface UsageRow {
  id: string;
  itemId: string;
  agentName: string;
  purpose: string;
  outcome: Outcome;
  createdAt: string;
}
export interface UsageHistory {
  rows: UsageRow[];
  stats: { total: number; good: number; bad: number };
}
export interface BackupFile {
  name: string;
  path: string;
  sizeBytes: number;
  createdAt: string;
}
export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}
export interface ListParams {
  folderId?: string;
  type?: ItemType;
  tag?: string;
  minRating?: number;
  status?: ItemStatus;
  createdBy?: 'user' | 'agent';
  sort?: 'newest' | 'rating' | 'mostUsed';
  limit?: number;
  offset?: number;
  q?: string;
}
export interface TrashEntry {
  kind: 'folder' | 'item';
  id: string;
  name: string;
  trashedAt: string;
}
export interface SkillInfo {
  name: string;
  title: string;
  description: string;
  source: 'bundled' | 'user';
}
export interface Skill extends SkillInfo {
  content: string;
  missing?: boolean;
}
export interface AssetResult {
  id: string;
  title: string;
  url: string;
  thumbnail: string | null;
  license: string;
  licenseVersion: string | null;
  creator: string | null;
  source: string | null;
  attribution: string;
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
}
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
export interface TextAsset {
  id: string;
  title: string;
  mood: string;
  text: string;
  usage: string;
}
export interface AssetSearch {
  kind: 'image' | 'audio' | 'font' | 'text';
  query: string;
  total: number;
  results: Array<AssetResult | FontAsset | TextAsset>;
  note: string;
}
export interface UploadResult {
  items: ItemSummary[];
  errors: Array<{ name: string; message: string }>;
}

function query(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params as Record<string, unknown>)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: {
      ...(init?.body !== undefined && !(init.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...init?.headers,
    },
  });
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  const data: unknown = text ? JSON.parse(text) : undefined;
  if (!response.ok) {
    const envelope = (data as { error?: ApiProblem } | null)?.error;
    throw new ApiError(
      envelope ?? { code: 'INTERNAL', message: `Request failed (${response.status}).` },
      response.status,
    );
  }
  return data as T;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
});

export const api = {
  health: () => request<Health>('/health'),
  getSettings: () => request<Settings>('/settings'),
  putSettings: (body: Partial<Settings>) => request<Settings>('/settings', json('PUT', body)),
  moveLibrary: (newPath: string) =>
    request<{ ok: boolean; newPath: string }>('/settings/move-library', json('POST', { newPath })),
  browseFolders: (folderPath?: string) =>
    request<{ path: string; entries: Array<{ name: string; path: string }>; roots: string[] }>(
      '/settings/browse-folders',
      json('POST', { path: folderPath }),
    ),
  makeFolder: (parent: string, name: string) =>
    request<{ path: string }>('/settings/make-folder', json('POST', { parent, name })),

  listFolders: (parentId?: string, depth = 10) =>
    request<{ folders: Folder[] }>(`/folders${query({ parentId, depth })}`),
  createFolder: (body: { parentId?: string | null; name: string; emoji?: string | null; color?: string | null }) =>
    request<Folder>('/folders', json('POST', body)),
  patchFolder: (id: string, body: Partial<Pick<Folder, 'name' | 'emoji' | 'color' | 'sortOrder'>>) =>
    request<Folder>(`/folders/${encodeURIComponent(id)}`, json('PATCH', body)),
  moveFolder: (id: string, newParentId: string | null) =>
    request<Folder>(`/folders/${encodeURIComponent(id)}/move`, json('POST', { newParentId })),
  deleteFolder: (id: string) => request<undefined>(`/folders/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  breadcrumbs: (id: string) =>
    request<{ breadcrumbs: Folder[] }>(`/folders/${encodeURIComponent(id)}/breadcrumbs`),
  getTaste: (id: string) => request<TasteFile>(`/folders/${encodeURIComponent(id)}/taste`),
  putTaste: (id: string, content: string) =>
    request<TasteFile>(`/folders/${encodeURIComponent(id)}/taste`, json('PUT', { content })),

  listItems: (params: ListParams = {}) => request<Page<ItemSummary>>(`/items${query(params)}`),
  search: (params: ListParams = {}) => request<Page<ItemSummary>>(`/search${query(params)}`),
  getItem: (id: string) => request<ItemDetail>(`/items/${encodeURIComponent(id)}`),
  patchItem: (
    id: string,
    body: Partial<Pick<ItemDetail, 'title' | 'description' | 'whyILike' | 'tags' | 'rating'>>,
  ) => request<ItemDetail>(`/items/${encodeURIComponent(id)}`, json('PATCH', body)),
  deleteItem: (id: string) => request<undefined>(`/items/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  /** Trash then permanently remove — the dashboard's "Delete" action. */
  deleteItemPermanently: async (id: string) => {
    const encoded = encodeURIComponent(id);
    await request<undefined>(`/items/${encoded}`, { method: 'DELETE' });
    await request<undefined>(`/trash/item/${encoded}`, { method: 'DELETE' });
  },
  deleteFolderPermanently: async (id: string) => {
    const encoded = encodeURIComponent(id);
    await request<undefined>(`/folders/${encoded}`, { method: 'DELETE' });
    await request<undefined>(`/trash/folder/${encoded}`, { method: 'DELETE' });
  },
  addComment: (id: string, text: string, timestampSec?: number) =>
    request<AiComment>(`/items/${encodeURIComponent(id)}/comments`, json('POST', { text, timestampSec })),
  retryAnalysis: (id: string) =>
    request<{ jobId: string }>(`/items/${encodeURIComponent(id)}/retry-analysis`, json('POST')),
  upload: (form: FormData) => request<UploadResult>('/upload', { method: 'POST', body: form }),
  createLink: (url: string, folderId: string) =>
    request<{ jobId: string }>('/links', json('POST', { url, folderId })),
  downloaderStatus: () =>
    request<{ installed: boolean; version: string | null; path: string | null }>('/links/downloader'),
  updateDownloader: () => request<{ version: string }>('/links/downloader/update', json('POST')),

  listInbox: (params: { limit?: number; offset?: number } = {}) =>
    request<Page<ItemSummary>>(`/inbox${query(params)}`),
  approveInbox: (id: string, folderId: string) =>
    request<ItemDetail>(`/inbox/${encodeURIComponent(id)}/approve`, json('POST', { folderId })),
  rejectInbox: async (id: string) => {
    const encoded = encodeURIComponent(id);
    await request<undefined>(`/inbox/${encoded}/reject`, json('POST'));
    await request<undefined>(`/trash/item/${encoded}`, { method: 'DELETE' });
  },
  bulkApprove: (ids: string[], folderId: string) =>
    request<{ approved: number; failed: Array<{ id: string; message: string }> }>(
      '/inbox/bulk-approve',
      json('POST', { ids, folderId }),
    ),
  bulkReject: (ids: string[]) =>
    request<{ rejected: number; failed: Array<{ id: string; message: string }> }>(
      '/inbox/bulk-reject',
      json('POST', { ids }),
    ),

  listBoards: () => request<{ moodboards: Moodboard[] }>('/moodboards'),
  createBoard: (name: string, description?: string) =>
    request<Moodboard>('/moodboards', json('POST', { name, description })),
  getBoard: (id: string) => request<MoodboardDetail>(`/moodboards/${encodeURIComponent(id)}`),
  patchBoard: (id: string, body: Partial<Pick<Moodboard, 'name' | 'description'>>) =>
    request<Moodboard>(`/moodboards/${encodeURIComponent(id)}`, json('PATCH', body)),
  deleteBoard: (id: string) =>
    request<undefined>(`/moodboards/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  addBoardItem: (id: string, itemId: string, note?: string) =>
    request<{ ok: boolean }>(`/moodboards/${encodeURIComponent(id)}/items`, json('POST', { itemId, note })),
  removeBoardItem: (id: string, itemId: string) =>
    request<undefined>(`/moodboards/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    }),
  reorderBoard: (id: string, itemIds: string[]) =>
    request<{ ok: boolean }>(`/moodboards/${encodeURIComponent(id)}/reorder`, json('POST', { itemIds })),

  getUsage: (id: string) => request<UsageHistory>(`/items/${encodeURIComponent(id)}/usage`),
  patchUsage: (id: string, outcome: Outcome) =>
    request<UsageRow>(`/usage/${encodeURIComponent(id)}`, json('PATCH', { outcome })),

  createBackup: () => request<{ path: string; sizeBytes: number }>('/backup', json('POST')),
  listBackups: () => request<{ backups: BackupFile[] }>('/backup'),
  restoreBackup: (pathToRestore: string, confirmed: boolean) =>
    request<{ ok: boolean }>('/backup/restore', json('POST', { path: pathToRestore, confirmed })),
  exportFolder: (id: string) => request<{ path: string }>(`/folders/${encodeURIComponent(id)}/export`, json('POST')),
  exportMoodboard: (id: string) =>
    request<{ path: string }>(`/moodboards/${encodeURIComponent(id)}/export`, json('POST')),
  rescan: () => request<{ folders: number; items: number; durationMs: number }>('/rescan', json('POST')),
  listTrash: () => request<{ entries: TrashEntry[] }>('/trash'),
  restoreTrash: (kind: 'folder' | 'item', id: string) =>
    request<{ ok: boolean }>(`/trash/${kind}/${encodeURIComponent(id)}/restore`, json('POST')),
  deleteTrash: (kind: 'folder' | 'item', id: string) =>
    request<undefined>(`/trash/${kind}/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listSkills: () => request<{ skills: SkillInfo[] }>('/skills'),
  getSkill: (name: string) => request<Skill>(`/skills/${encodeURIComponent(name)}`),
  putSkill: (name: string, content: string) =>
    request<Skill>(`/skills/${encodeURIComponent(name)}`, json('PUT', { content })),
  deleteSkill: (name: string) =>
    request<undefined>(`/skills/${encodeURIComponent(name)}`, { method: 'DELETE' }),
  searchAssets: (kind: 'image' | 'audio' | 'font' | 'text', q: string, license?: string) =>
    request<AssetSearch>(`/assets${query({ kind, q, license })}`),
};
