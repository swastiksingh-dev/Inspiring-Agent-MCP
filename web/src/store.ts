import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface Toast {
  id: string;
  title: string;
  message?: string;
  tone: 'success' | 'error' | 'info';
  actionLabel?: string;
  onAction?: () => void;
}

export interface LinkProgress {
  jobId: string;
  url: string;
  percent: number;
  status: 'downloading' | 'done' | 'failed';
}

interface UiState {
  linkDownloads: LinkProgress[];
  upsertLinkDownload: (entry: Partial<LinkProgress> & { jobId: string }) => void;
  removeLinkDownload: (jobId: string) => void;
  sidebarCollapsed: boolean;
  drawerOpen: boolean;
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  aiPanelOpen: boolean;
  searchTerm: string;
  filterType: string | null;
  minRating: number | null;
  filterTag: string;
  sortBy: 'newest' | 'rating' | 'mostUsed' | 'agentFirst';
  createdByFilter: 'user' | 'agent' | null;
  viewMode: 'grid' | 'masonry' | 'list';
  theme: 'dark' | 'light';
  reducedMotion: boolean;
  celebrateCount: number;
  uploadOpen: boolean;
  uploadFolderId: string | null;
  /** Pre-fills the link field when a failed download is converted to a manual upload. */
  uploadLinkHint: string | null;
  toasts: Toast[];
  toggleSidebar: () => void;
  setDrawerOpen: (open: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setAiPanelOpen: (open: boolean) => void;
  setSearchTerm: (term: string) => void;
  setFilterType: (type: string | null) => void;
  setMinRating: (rating: number | null) => void;
  setFilterTag: (tag: string) => void;
  clearFilters: () => void;
  setSortBy: (sort: 'newest' | 'rating' | 'mostUsed' | 'agentFirst') => void;
  setCreatedByFilter: (value: 'user' | 'agent' | null) => void;
  setViewMode: (mode: 'grid' | 'masonry' | 'list') => void;
  setTheme: (theme: 'dark' | 'light') => void;
  setReducedMotion: (value: boolean) => void;
  celebrate: () => void;
  setUploadOpen: (open: boolean, folderId?: string | null, linkHint?: string | null) => void;
  pushToast: (toast: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;
}

let toastSequence = 0;

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
  linkDownloads: [],
  upsertLinkDownload: (entry) =>
    set((state) => {
      const existing = state.linkDownloads.find((item) => item.jobId === entry.jobId);
      const merged: LinkProgress = {
        ...(existing ?? { url: '', percent: 0, status: 'downloading' as const }),
        ...entry,
      };
      return {
        linkDownloads: existing
          ? state.linkDownloads.map((item) => (item.jobId === entry.jobId ? merged : item))
          : [...state.linkDownloads, merged],
      };
    }),
  removeLinkDownload: (jobId) =>
    set((state) => ({ linkDownloads: state.linkDownloads.filter((item) => item.jobId !== jobId) })),
  sidebarCollapsed: false,
  drawerOpen: false,
  paletteOpen: false,
  shortcutsOpen: false,
  aiPanelOpen: false,
  searchTerm: '',
  filterType: null,
  minRating: null,
  filterTag: '',
  sortBy: 'newest',
  createdByFilter: null,
  viewMode: 'grid',
  theme: 'dark',
  reducedMotion: false,
  celebrateCount: 0,
  uploadOpen: false,
  uploadFolderId: null,
  uploadLinkHint: null,
  toasts: [],
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setAiPanelOpen: (aiPanelOpen) => set({ aiPanelOpen }),
  setSearchTerm: (searchTerm) => set({ searchTerm }),
  setFilterType: (filterType) => set({ filterType }),
  setMinRating: (minRating) => set({ minRating }),
  setFilterTag: (filterTag) => set({ filterTag }),
  clearFilters: () =>
    set({ filterType: null, minRating: null, filterTag: '', createdByFilter: null }),
  setSortBy: (sortBy) => set({ sortBy }),
  setCreatedByFilter: (createdByFilter) => set({ createdByFilter }),
  setViewMode: (viewMode) => set({ viewMode }),
  setTheme: (theme) => set({ theme }),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  celebrate: () => set((state) => ({ celebrateCount: state.celebrateCount + 1 })),
  setUploadOpen: (uploadOpen, uploadFolderId = null, uploadLinkHint = null) =>
    set({ uploadOpen, uploadFolderId, uploadLinkHint }),
  pushToast: (toast) =>
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { ...toast, id: `toast-${toastSequence++}` }],
    })),
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: 'iam-ui-prefs',
      storage: createJSONStorage(() => localStorage),
      // Server data and transient UI (dialogs, toasts, drawer) stay in memory.
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
        viewMode: state.viewMode,
        filterType: state.filterType,
        minRating: state.minRating,
        filterTag: state.filterTag,
        sortBy: state.sortBy,
        createdByFilter: state.createdByFilter,
      }),
    },
  ),
);

/** True when either the OS preference or the in-app toggle disables motion. */
export function motionDisabled(reducedMotion: boolean): boolean {
  return (
    reducedMotion ||
    (typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  );
}
