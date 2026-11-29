import { Database, Download, HardDrive, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  useBackups,
  useCreateBackup,
  useFolders,
  useRestoreBackup,
  useRestoreTrash,
  useRescan,
  useSettings,
  useTrash,
  useDeleteTrash,
  useUpdateSettings,
  useMoveLibrary,
  useDownloader,
  useUpdateDownloader,
} from '../api/hooks.js';
import { checkForUpdates, type UpdateInfo } from '../api/updates.js';
import { AiSettingsSection } from '../components/ai/AiSettingsSection.js';
import { StoragePicker } from '../components/StoragePicker.js';
import { Button } from '../components/ui/Button.js';
import { FolderPicker } from '../components/ui/FolderPicker.js';
import { Field, focusRing, Input } from '../components/ui/Input.js';
import { Tabs, TabPanel } from '../components/ui/Tabs.js';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.js';
import { useUiStore } from '../store.js';

const SNIPPETS: Record<string, string> = {
  OpenCode: `// opencode.json — project root or ~/.config/opencode/
{
  "mcp": {
    "servers": {
      "inspiring-agent": {
        "type": "local",
        "command": ["npx", "-y", "@swastiksinghdev/inspiring-agent-mcp", "--stdio"]
      }
    }
  }
}
// Remote fallback (only when the server is already running):
// { "type": "remote", "url": "http://127.0.0.1:4747/mcp" }`,
  'Claude Code': `claude mcp add --transport http inspiring-agent http://localhost:4747/mcp
# or stdio:
claude mcp add inspiring-agent -- npx -y @swastiksinghdev/inspiring-agent-mcp --stdio`,
  Cursor: `// Cursor Settings → MCP → Add new global MCP server
{
  "mcpServers": {
    "inspiring-agent": {
      "url": "http://localhost:4747/mcp"
    }
  }
}`,
};

export function SettingsScreen() {
  const settings = useSettings();
  const update = useUpdateSettings();
  const moveLibrary = useMoveLibrary();
  const folders = useFolders(undefined, 10);
  const backups = useBackups();
  const createBackup = useCreateBackup();
  const restoreBackup = useRestoreBackup();
  const rescan = useRescan();
  const trash = useTrash();
  const restoreTrash = useRestoreTrash();
  const deleteTrash = useDeleteTrash();
  const setReducedMotion = useUiStore((state) => state.setReducedMotion);
  const pushToast = useUiStore((state) => state.pushToast);
  const [draftLimit, setDraftLimit] = useState('');
  const [movePath, setMovePath] = useState('');
  const [restorePath, setRestorePath] = useState<string | null>(null);
  const [confirmRescan, setConfirmRescan] = useState(false);
  const [snippetTab, setSnippetTab] = useState('OpenCode');
  const [showMove, setShowMove] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const downloader = useDownloader();
  const updateDownloader = useUpdateDownloader();
  const s = settings.data;

  const toastError = (error: unknown) => pushToast({ title: 'Something went wrong', message: (error as Error).message, tone: 'error' });

  return (
    <div className="mx-auto max-w-[1000px] px-4 pb-24 pt-6 md:px-6 lg:pb-10">
      <p className="mono-label mb-2 text-accent">Preferences</p>
      <h1 tabIndex={-1} className="mb-7 font-mono text-2xl font-bold text-text outline-none">Settings & Backup</h1>

      <section className="mb-5 rounded-card border border-border bg-surface p-5">
        <h2 className="mono-label mb-4">Library</h2>
        <div className="space-y-4">
          <div>
            <p className="mono-label mb-1">Location</p>
            <p className="break-all font-mono text-[13px] text-text">{s?.libraryLocation ?? '…'}</p>
            <button type="button" onClick={() => { setShowMove((value) => !value); setMovePath(''); }} className="mt-2 font-mono text-[12px] text-accent hover:underline">
              {showMove ? 'Cancel' : 'Change location…'}
            </button>
            {showMove ? (
              <div className="mt-3 rounded-control border border-border bg-bg p-3">
                <StoragePicker
                  id="settings-storage-location"
                  value={movePath || (s?.libraryLocation ?? '')}
                  onChange={setMovePath}
                  busy={moveLibrary.isPending}
                />
                <div className="mt-3 flex justify-end">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!movePath.trim() || movePath.trim() === s?.libraryLocation}
                    loading={moveLibrary.isPending}
                    onClick={() => void moveLibrary.mutateAsync(movePath.trim())
                      .then(() => {
                        setShowMove(false);
                        setMovePath('');
                        pushToast({ title: 'Library moved', message: 'Videos, folders and data are now stored in the new location.', tone: 'success' });
                      })
                      .catch(toastError)}
                  >
                    Move everything here
                  </Button>
                </div>
                <p className="mt-2 text-[12px] text-muted">
                  Copies videos, folders, sidecars, analysis, inbox and the index. Nothing is deleted. Takes effect immediately and is remembered after a restart.
                </p>
              </div>
            ) : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Upload limit (MB)" hint="Port is fixed at 4747 — shown read-only below.">
              <Input type="number" min={1} max={2048} value={draftLimit || String(s?.uploadLimitMb ?? 2048)}
                onChange={(event) => setDraftLimit(event.target.value)}
                onBlur={() => {
                  const value = Number(draftLimit);
                  if (value >= 1 && value <= 2048) void update.mutateAsync({ uploadLimitMb: value }).then(() => setDraftLimit('')).catch(toastError);
                }} />
            </Field>
            <Field label="Port">
              <Input value="4747" readOnly aria-label="Server port (fixed)" className="text-muted" />
            </Field>
          </div>
          <label className="flex items-center gap-3 text-sm text-text">
            <input type="checkbox" checked={Boolean(s?.autoApprove)}
              onChange={(event) => void update.mutateAsync({ autoApprove: event.target.checked }).catch(toastError)}
              className={`h-4 w-4 accent-[var(--color-accent)] ${focusRing}`} />
            Auto-approve agent saves
            <span className="font-mono text-[11px] text-warning">(off by default)</span>
          </label>
          {s?.autoApprove ? (
            <div className="pl-7">
              <FolderPicker folders={folders.data?.folders ?? []} value={s.autoApproveFolderId}
                onChange={(id) => void update.mutateAsync({ autoApproveFolderId: id }).catch(toastError)} />
            </div>
          ) : null}
          <label className="flex items-center gap-3 text-sm text-text">
            <input type="checkbox" checked={s?.linksEnabled !== false}
              onChange={(event) => void update.mutateAsync({ linksEnabled: event.target.checked }).catch(toastError)}
              className={`h-4 w-4 accent-[var(--color-accent)] ${focusRing}`} />
            Enable link downloads
            <span className="font-mono text-[11px] text-muted">paste a URL in the upload card</span>
          </label>
          <label className="flex items-center gap-3 text-sm text-text">
            <input type="checkbox" checked={Boolean(s?.hideAgentBadge)}
              onChange={(event) => void update.mutateAsync({ hideAgentBadge: event.target.checked }).catch(toastError)}
              className={`h-4 w-4 accent-[var(--color-accent)] ${focusRing}`} />
            Hide the agent badge on cards
          </label>
          <div className="flex flex-wrap gap-6">
            <label className="flex items-center gap-3 text-sm text-text">
              <input type="checkbox" checked={s?.theme === 'light'}
                onChange={(event) => {
                  const theme = event.target.checked ? 'light' : 'dark';
                  void update.mutateAsync({ theme }).then(() => { document.documentElement.dataset.theme = theme; }).catch(toastError);
                }}
                className={`h-4 w-4 accent-[var(--color-accent)] ${focusRing}`} />
              Light theme
            </label>
            <label className="flex items-center gap-3 text-sm text-text">
              <input type="checkbox" checked={Boolean(s?.reducedMotion)}
                onChange={(event) => {
                  void update.mutateAsync({ reducedMotion: event.target.checked }).catch(toastError);
                  setReducedMotion(event.target.checked);
                }}
                className={`h-4 w-4 accent-[var(--color-accent)] ${focusRing}`} />
              Reduced motion
            </label>
          </div>
          <p className="font-mono text-[11px] text-muted">Analysis concurrency: {s?.analysisConcurrency ?? 1} worker(s)</p>
        </div>
      </section>

      <AiSettingsSection />

      <section className="mb-5 rounded-card border border-border bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="mono-label mb-1 flex items-center gap-2"><RefreshCw size={14} /> Updates</h2>
            <p className="text-[13px] text-muted">
              Running v{updateInfo?.current ?? '1.0.0'} · {updateInfo ? `latest v${updateInfo.latest}` : 'not checked yet'}
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            loading={checking}
            onClick={() => {
              setChecking(true);
              void checkForUpdates(true).then((info) => {
                setUpdateInfo(info);
                setChecking(false);
                if (!info) {
                  pushToast({
                    title: 'Update check unavailable',
                    message: 'This build only allows same-origin requests. Check npm manually if you need the latest version.',
                    tone: 'info',
                  });
                  return;
                }
                pushToast({
                  title: info.available ? `Update available · v${info.latest}` : 'You are up to date',
                  tone: info.available ? 'info' : 'success',
                });
              });
            }}
          >
            Check now
          </Button>
        </div>
        {updateInfo?.available ? (
          <div className="flex flex-wrap items-center gap-3 rounded-control border border-accent/40 bg-accent/10 p-3 text-[13px] text-text">
            <span>A newer version is available — v{updateInfo.latest}.</span>
            <a
              href="https://www.npmjs.com/package/@swastiksinghdev/inspiring-agent-mcp"
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-accent hover:underline"
            >
              View on npm ↗
            </a>
          </div>
        ) : null}
        <p className="mt-3 text-[12px] text-muted">Checked once a day. The library works fully offline.</p>
      </section>

      <section className="mb-5 rounded-card border border-border bg-surface p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="mono-label mb-1 flex items-center gap-2"><Download size={14} /> Downloader</h2>
            <p className="text-[13px] text-muted">
              {downloader.data?.installed
                ? `yt-dlp installed · ${downloader.data.version ?? 'unknown version'}`
                : 'Not installed yet — downloaded automatically on first use.'}
            </p>
          </div>
          <Button
            size="sm"
            variant="secondary"
            loading={updateDownloader.isPending}
            disabled={!s?.linksEnabled}
            onClick={() =>
              void updateDownloader.mutateAsync().then(() =>
                pushToast({ title: 'Downloader updated', tone: 'success' }),
              ).catch(toastError)
            }
          >
            Update downloader
          </Button>
        </div>
        <p className="text-[12px] text-muted">Sites change often. If a link fails, update the downloader or upload the file instead.</p>
      </section>

      <section className="mb-5 rounded-card border border-border bg-surface p-5">
        <h2 className="mono-label mb-4 flex items-center gap-2"><Download size={14} /> Backup</h2>
        <Button size="sm" variant="primary" loading={createBackup.isPending}
          onClick={() => void createBackup.mutateAsync().then(() => pushToast({ title: 'Backup created', tone: 'success' })).catch(toastError)}>
          Create backup now
        </Button>
        <ul className="mt-4 space-y-2">
          {(backups.data?.backups ?? []).map((backup) => (
            <li key={backup.path} className="flex flex-wrap items-center gap-3 rounded-control border border-border bg-bg px-3 py-2 text-[13px]">
              <span className="truncate font-mono text-text">{backup.name}</span>
              <span className="font-mono text-[11px] text-muted">{(backup.sizeBytes / 1024 / 1024).toFixed(1)} MB</span>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setRestorePath(backup.path)}>
                <RotateCcw size={13} /> Restore
              </Button>
            </li>
          ))}
          {(backups.data?.backups.length ?? 0) === 0 ? <li className="text-[13px] text-muted">No backups yet.</li> : null}
        </ul>
      </section>

      <section className="mb-5 rounded-card border border-border bg-surface p-5">
        <h2 className="mono-label mb-4 flex items-center gap-2"><Database size={14} /> Connect an agent</h2>
        <Tabs value={snippetTab} onValueChange={setSnippetTab} tabs={Object.keys(SNIPPETS).map((key) => ({ value: key, label: key }))}>
          {Object.entries(SNIPPETS).map(([key, snippet]) => (
            <TabPanel key={key} value={key} className="pt-4">
              <pre className="overflow-x-auto rounded-control border border-border bg-bg p-4 font-mono text-[12px] leading-5 text-text">{snippet}</pre>
              <Button size="sm" variant="secondary" className="mt-3"
                onClick={() => { void navigator.clipboard.writeText(snippet); pushToast({ title: `${key} snippet copied`, tone: 'success' }); }}>
                Copy snippet
              </Button>
            </TabPanel>
          ))}
        </Tabs>
        <p className="mt-3 text-[12px] text-muted">The agent should call <code className="font-mono text-accent">get_taste_profile</code> first. Re-verify each config format against your client's docs before publishing.</p>
      </section>

      <section className="rounded-card border border-danger/30 bg-danger/5 p-5">
        <h2 className="mono-label mb-4 text-danger">Danger zone</h2>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" loading={rescan.isPending} onClick={() => setConfirmRescan(true)}>
            <RefreshCw size={14} /> Rescan library
          </Button>
          <Button size="sm" variant="secondary" onClick={() => window.location.assign('/onboarding')}>Replay onboarding</Button>
        </div>
        {trash.data?.entries.length ? (
          <div className="mt-4 space-y-2">
            <p className="mono-label">Trash ({trash.data.entries.length})</p>
            {trash.data.entries.map((entry) => (
              <div key={`${entry.kind}-${entry.id}`} className="flex items-center gap-3 rounded-control border border-border bg-surface px-3 py-2 text-[13px]">
                <span className="truncate font-mono text-text">{entry.name}</span>
                <span className="mono-label">{entry.kind}</span>
                <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void restoreTrash.mutateAsync({ kind: entry.kind, id: entry.id })}>Restore</Button>
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => void deleteTrash.mutateAsync({ kind: entry.kind, id: entry.id })} aria-label={`Permanently delete ${entry.name}`}><Trash2 size={14} /></Button>
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <ConfirmDialog open={Boolean(restorePath)} onOpenChange={(open) => !open && setRestorePath(null)}
        title="Restore this backup?" description="This replaces the current library files and rebuilds the index. You should create a backup first."
        confirmLabel="Restore" danger
        onConfirm={async () => { if (restorePath) await restoreBackup.mutateAsync({ pathToRestore: restorePath, confirmed: true }); }}>
        <p className="break-all font-mono text-[12px] text-muted">{restorePath}</p>
      </ConfirmDialog>
      <ConfirmDialog open={confirmRescan} onOpenChange={setConfirmRescan} title="Rescan library?"
        description="Rebuild the SQLite index from files and sidecars. Your files are not changed."
        confirmLabel="Rescan"
        onConfirm={async () => {
          const result = await rescan.mutateAsync();
          pushToast({ title: 'Rescan complete', message: `${result.folders} folders · ${result.items} items`, tone: 'success' });
        }} />
      <div className="mt-6 flex items-center gap-2 font-mono text-[11px] text-muted">
        <HardDrive size={12} /> Everything stays on this machine. No accounts, no telemetry.
      </div>
    </div>
  );
}
