import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useUiStore } from '../store.js';
import { api, type ListParams } from './client.js';

/** One place for cache keys — SSE invalidates these, never mirrors payloads. */
export const keys = {
  folders: ['folders'] as const,
  items: (params: ListParams = {}) => ['items', params] as const,
  item: (id: string) => ['item', id] as const,
  usage: (id: string) => ['usage', id] as const,
  inbox: ['inbox'] as const,
  boards: ['boards'] as const,
  board: (id: string) => ['board', id] as const,
  taste: (id: string) => ['taste', id] as const,
  breadcrumbs: (id: string) => ['breadcrumbs', id] as const,
  settings: ['settings'] as const,
  backups: ['backups'] as const,
  trash: ['trash'] as const,
  health: ['health'] as const,
  skills: ['skills'] as const,
  skill: (name: string) => ['skill', name] as const,
};

export const useHealth = () => useQuery({ queryKey: keys.health, queryFn: api.health });

export const useSettings = () =>
  useQuery({ queryKey: keys.settings, queryFn: api.getSettings, staleTime: 30_000 });

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.putSettings,
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.settings }),
  });
}

export function useMoveLibrary() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.moveLibrary,
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.settings }),
  });
}

export const useFolders = (parentId?: string, depth = 10) =>
  useQuery({
    queryKey: [...keys.folders, parentId, depth],
    queryFn: () => api.listFolders(parentId, depth),
  });

export function useCreateFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createFolder,
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.folders }),
  });
}

export function usePatchFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (variables: Parameters<typeof api.patchFolder>[1] & { id: string }) => {
      const { id, ...body } = variables;
      return api.patchFolder(id, body);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.folders }),
  });
}

export function useMoveFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, newParentId }: { id: string; newParentId: string | null }) =>
      api.moveFolder(id, newParentId),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.folders }),
  });
}

export function useDeleteFolder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteFolder,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.folders });
      void qc.invalidateQueries({ queryKey: keys.items() });
      void qc.invalidateQueries({ queryKey: keys.trash });
    },
  });
}

export const useBreadcrumbs = (id?: string) =>
  useQuery({
    queryKey: keys.breadcrumbs(id ?? ''),
    queryFn: () => api.breadcrumbs(id ?? ''),
    enabled: Boolean(id),
  });

export const useTaste = (id?: string) =>
  useQuery({
    queryKey: keys.taste(id ?? ''),
    queryFn: () => api.getTaste(id ?? ''),
    enabled: Boolean(id),
  });

export function useSaveTaste(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: string) => api.putTaste(id, content),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.taste(id) }),
  });
}

export const useItems = (params: ListParams) =>
  useQuery({ queryKey: keys.items(params), queryFn: () => api.listItems(params) });

export const useSearch = (params: ListParams) =>
  useQuery({ queryKey: ['search', params], queryFn: () => api.search(params) });

export const useItem = (id?: string) =>
  useQuery({
    queryKey: keys.item(id ?? ''),
    queryFn: () => api.getItem(id ?? ''),
    enabled: Boolean(id),
  });

export function usePatchItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (variables: Parameters<typeof api.patchItem>[1] & { id: string }) => {
      const { id, ...body } = variables;
      return api.patchItem(id, body);
    },
    onSuccess: (_data, variables) => {
      void qc.invalidateQueries({ queryKey: keys.item(variables.id) });
      void qc.invalidateQueries({ queryKey: keys.items() });
    },
  });
}

export function useDeleteItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteItem,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.items() });
      void qc.invalidateQueries({ queryKey: keys.folders });
      void qc.invalidateQueries({ queryKey: keys.trash });
    },
  });
}

export const useDownloader = () =>
  useQuery({ queryKey: ['downloader'], queryFn: api.downloaderStatus, staleTime: 60_000 });

export function useUpdateDownloader() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.updateDownloader,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['downloader'] }),
  });
}

export function useCreateLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ url, folderId }: { url: string; folderId: string }) => api.createLink(url, folderId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.items() });
      void qc.invalidateQueries({ queryKey: keys.folders });
    },
  });
}

/**
 * Honest deletion: one trash move, then a toast whose Undo action restores it.
 * The UI never performs a second (permanent) DELETE behind the user's back.
 */
export function useTrashWithUndo() {
  const qc = useQueryClient();
  const pushToast = useUiStore((state) => state.pushToast);

  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: keys.folders });
    void qc.invalidateQueries({ queryKey: keys.items() });
    void qc.invalidateQueries({ queryKey: keys.inbox });
    void qc.invalidateQueries({ queryKey: keys.trash });
  }, [qc]);

  return useCallback(
    async (options: {
      kind: 'item' | 'folder';
      id: string;
      label: string;
      /** The single trash call (DELETE /api/items/:id, /folders/:id or inbox reject). */
      remove: () => Promise<unknown>;
      /** Runs after the trash call resolves (e.g. navigate away from a deleted item). */
      after?: () => void;
    }) => {
      try {
        await options.remove();
        if (options.kind === 'item') {
          qc.removeQueries({ queryKey: keys.item(options.id) });
          qc.removeQueries({ queryKey: keys.usage(options.id) });
        }
        invalidate();
        options.after?.();
        pushToast({
          title: `Moved “${options.label}” to Trash`,
          message: 'Nothing was permanently deleted. You can undo this.',
          tone: 'info',
          actionLabel: 'Undo',
          onAction: () => {
            void api
              .restoreTrash(options.kind, options.id)
              .then(() => {
                invalidate();
                pushToast({ title: `Restored “${options.label}”`, tone: 'success' });
              })
              .catch((error: Error) =>
                pushToast({ title: 'Could not undo', message: error.message, tone: 'error' }),
              );
          },
        });
      } catch (error) {
        pushToast({
          title: 'Could not move to Trash',
          message: (error as Error).message,
          tone: 'error',
        });
        throw error;
      }
    },
    [invalidate, pushToast, qc],
  );
}

export function useRetryAnalysis() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.retryAnalysis,
    onSuccess: (_data, id) => void qc.invalidateQueries({ queryKey: keys.item(id) }),
  });
}

export function useUpload() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.upload,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.items() });
      void qc.invalidateQueries({ queryKey: keys.folders });
    },
  });
}

export const useInbox = () => useQuery({ queryKey: keys.inbox, queryFn: () => api.listInbox({ limit: 100 }) });

export function useApproveInbox() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, folderId }: { id: string; folderId: string }) => api.approveInbox(id, folderId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.inbox });
      void qc.invalidateQueries({ queryKey: keys.items() });
      void qc.invalidateQueries({ queryKey: keys.folders });
    },
  });
}

export function useRejectInbox() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.rejectInbox,
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.inbox }),
  });
}

export function useBulkApprove() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ids, folderId }: { ids: string[]; folderId: string }) => api.bulkApprove(ids, folderId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.inbox });
      void qc.invalidateQueries({ queryKey: keys.items() });
    },
  });
}

export function useBulkReject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.bulkReject,
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.inbox }),
  });
}

export const useBoards = () => useQuery({ queryKey: keys.boards, queryFn: api.listBoards });
export const useBoard = (id?: string) =>
  useQuery({
    queryKey: keys.board(id ?? ''),
    queryFn: () => api.getBoard(id ?? ''),
    enabled: Boolean(id),
  });

function useBoardMutation<T>(fn: (input: T) => Promise<unknown>, id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.boards });
      if (id) void qc.invalidateQueries({ queryKey: keys.board(id) });
    },
  });
}

export const useCreateBoard = () =>
  useBoardMutation((input: { name: string; description?: string }) =>
    api.createBoard(input.name, input.description),
  );
export const usePatchBoard = (id: string) =>
  useBoardMutation((input: Parameters<typeof api.patchBoard>[1]) => api.patchBoard(id, input), id);
export const useDeleteBoard = (id: string) =>
  useBoardMutation(() => api.deleteBoard(id), id);
export const useAddBoardItem = (id: string) =>
  useBoardMutation(
    (input: { itemId: string; note?: string }) => api.addBoardItem(id, input.itemId, input.note),
    id,
  );
export const useRemoveBoardItem = (id: string) =>
  useBoardMutation((itemId: string) => api.removeBoardItem(id, itemId), id);
export const useReorderBoard = (id: string) =>
  useBoardMutation((itemIds: string[]) => api.reorderBoard(id, itemIds), id);
/** Persists an inline moodboard note (REST request — see docs/COORDINATION.md). */
export const useUpdateBoardItemNote = (id: string) =>
  useBoardMutation(
    (input: { itemId: string; note: string }) => api.updateBoardItemNote(id, input.itemId, input.note),
    id,
  );

export const useUsage = (id?: string) =>
  useQuery({ queryKey: keys.usage(id ?? ''), queryFn: () => api.getUsage(id ?? ''), enabled: Boolean(id) });

export function usePatchUsage(itemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome: 'good' | 'bad' | 'unknown' }) =>
      api.patchUsage(id, outcome),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.usage(itemId) });
      void qc.invalidateQueries({ queryKey: keys.item(itemId) });
    },
  });
}

export const useBackups = () => useQuery({ queryKey: keys.backups, queryFn: api.listBackups });
export function useCreateBackup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createBackup,
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.backups }),
  });
}
export function useRestoreBackup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ pathToRestore, confirmed }: { pathToRestore: string; confirmed: boolean }) =>
      api.restoreBackup(pathToRestore, confirmed),
    onSuccess: () => {
      for (const key of [keys.folders, keys.items(), keys.inbox, keys.boards, keys.settings])
        void qc.invalidateQueries({ queryKey: key });
    },
  });
}
export function useRescan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.rescan,
    onSuccess: () => {
      for (const key of [keys.folders, keys.items(), keys.inbox, keys.boards])
        void qc.invalidateQueries({ queryKey: key });
    },
  });
}
export const useTrash = () => useQuery({ queryKey: keys.trash, queryFn: api.listTrash });
export function useRestoreTrash() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id }: { kind: 'folder' | 'item'; id: string }) => api.restoreTrash(kind, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.trash });
      void qc.invalidateQueries({ queryKey: keys.folders });
      void qc.invalidateQueries({ queryKey: keys.items() });
    },
  });
}
export function useDeleteTrash() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id }: { kind: 'folder' | 'item'; id: string }) => api.deleteTrash(kind, id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.trash }),
  });
}

export const useSkills = () =>
  useQuery({ queryKey: keys.skills, queryFn: api.listSkills });

export const useSkill = (name?: string) =>
  useQuery({
    queryKey: keys.skill(name ?? ''),
    queryFn: () => api.getSkill(name ?? ''),
    enabled: Boolean(name),
  });

export function useSaveSkill(name: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: string) => api.putSkill(name, content),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.skills });
      void qc.invalidateQueries({ queryKey: keys.skill(name) });
    },
  });
}

export function useDeleteSkill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.deleteSkill,
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.skills }),
  });
}
