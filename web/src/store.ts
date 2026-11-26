import { create } from 'zustand';

export interface Toast {
  id: string;
  title: string;
  message?: string;
  tone: 'success' | 'error' | 'info';
  actionLabel?: string;
  onAction?: () => void;
}

interface UiState {
  sidebarCollapsed: boolean;
  drawerOpen: boolean;
  paletteOpen: boolean;
  shortcutsOpen: boolean;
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
  toasts: Toast[];
  toggleSidebar: () => void;
  setDrawerOpen: (open: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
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
  setUploadOpen: (open: boolean, folderId?: string | null) => void;
  pushToast: (toast: Omit<Toast, 'id'>) => void;
  dismissToast: (id: string) => void;
}

let toastSequence = 0;

export const useUiStore = create<UiState>((set) => ({
  sidebarCollapsed:
    typeof localStorage !== 'undefined' && localStorage.getItem('iam-sidebar-collapsed') === '1',
  drawerOpen: false,
  paletteOpen: false,
  shortcutsOpen: false,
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
  toasts: [],
  toggleSidebar: () =>
    set((state) => {
      const next = !state.sidebarCollapsed;
      localStorage.setItem('iam-sidebar-collapsed', next ? '1' : '0');
      return { sidebarCollapsed: next };
    }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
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
  setUploadOpen: (uploadOpen, uploadFolderId = null) => set({ uploadOpen, uploadFolderId }),
  pushToast: (toast) =>
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { ...toast, id: `toast-${toastSequence++}` }],
    })),
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

/** True when either the OS preference or the in-app toggle disables motion. */
export function motionDisabled(reducedMotion: boolean): boolean {
  return (
    reducedMotion ||
    (typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  );
}
