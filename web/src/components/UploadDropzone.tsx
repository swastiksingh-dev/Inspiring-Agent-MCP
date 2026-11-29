import { useQueryClient } from '@tanstack/react-query';
import { FileUp, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { UploadResult } from '../api/client.js';
import { useCreateLink, useFolders, useSettings } from '../api/hooks.js';
import { useUiStore } from '../store.js';
import { Button } from './ui/Button.js';
import { Dialog } from './ui/Dialog.js';
import { FolderPicker } from './ui/FolderPicker.js';
import { Field, Input, Textarea } from './ui/Input.js';

interface Meta {
  title: string;
  description: string;
  whyILike: string;
  tags: string;
  rating: number | null;
}

function sendFile(
  file: File,
  folderId: string | null,
  meta: Meta,
  onProgress: (percent: number) => void,
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    if (folderId) form.append('folderId', folderId);
    form.append('files[]', file);
    if (meta.title) form.append('title', meta.title);
    if (meta.description) form.append('description', meta.description);
    if (meta.whyILike) form.append('whyILike', meta.whyILike);
    if (meta.tags) form.append('tags', JSON.stringify(meta.tags.split(',').map((tag) => tag.trim()).filter(Boolean)));
    if (meta.rating) form.append('rating', String(meta.rating));

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      try {
        const body: unknown = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(body as UploadResult);
        else {
          const problem = (body as { error?: { message?: string } })?.error;
          reject(new Error(problem?.message ?? `Upload failed (${xhr.status}).`));
        }
      } catch {
        reject(new Error('Upload failed — the server returned an unexpected response.'));
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload.'));
    xhr.send(form);
  });
}

export function UploadDropzone() {
  const open = useUiStore((state) => state.uploadOpen);
  const folderId = useUiStore((state) => state.uploadFolderId);
  const linkHint = useUiStore((state) => state.uploadLinkHint);
  const setOpen = useUiStore((state) => state.setUploadOpen);
  const pushToast = useUiStore((state) => state.pushToast);
  const qc = useQueryClient();
  const folders = useFolders(undefined, 10);
  const settings = useSettings();
  const createLink = useCreateLink();
  const inputRef = useRef<HTMLInputElement>(null);
  const [destination, setDestination] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [meta, setMeta] = useState<Meta>({ title: '', description: '', whyILike: '', tags: '', rating: null });
  // Keyed by "<name>#<index>" so duplicate filenames get independent progress bars.
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (open) setDestination(folderId ?? folders.data?.folders[0]?.id ?? null);
  }, [open, folderId, folders.data?.folders]);

  // A failed link download can hand its URL straight to the manual upload form.
  useEffect(() => {
    if (open && linkHint) setLinkUrl(linkHint);
  }, [open, linkHint]);

  useEffect(() => {
    const hasFiles = (event: DragEvent) => Array.from(event.dataTransfer?.types ?? []).includes('Files');
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(true);
    };
    const onDragLeave = (event: DragEvent) => {
      if (event.relatedTarget === null) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(false);
      const dropped = Array.from(event.dataTransfer?.files ?? []);
      if (dropped.length > 0) {
        setFiles((current) => [...current, ...dropped]);
        setOpen(true, folderId);
      }
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [folderId, setOpen]);

  const start = async () => {
    if (files.length === 0 || busy) return;
    if (!destination) {
      pushToast({ title: 'Create a folder first', message: 'References need a destination folder.', tone: 'error' });
      return;
    }
    setBusy(true);
    let uploaded = 0;
    for (const [index, file] of files.entries()) {
      const key = `${file.name}#${index}`;
      try {
        const result = await sendFile(file, destination, meta, (percent) =>
          setProgress((current) => ({ ...current, [key]: percent })),
        );
        uploaded += result.items.length;
        for (const error of result.errors)
          pushToast({ title: `Skipped ${error.name}`, message: error.message, tone: 'error' });
      } catch (error) {
        pushToast({ title: `Failed: ${file.name}`, message: (error as Error).message, tone: 'error' });
      }
    }
    await qc.invalidateQueries();
    setBusy(false);
    setFiles([]);
    setProgress({});
    setMeta({ title: '', description: '', whyILike: '', tags: '', rating: null });
    setOpen(false);
    if (uploaded > 0)
      pushToast({
        title: `${uploaded} reference${uploaded === 1 ? '' : 's'} added`,
        message: 'Analysis is running in the background.',
        tone: 'success',
      });
  };

  return (
    <>
      {dragging ? (
        <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center bg-bg/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4 rounded-[var(--radius-dialog)] border-2 border-dashed border-accent bg-surface px-16 py-12">
            <FileUp size={48} className="text-accent" />
            <p className="font-mono text-lg text-text">Drop to add to your library</p>
          </div>
        </div>
      ) : null}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) {
            setFiles([]);
            setProgress({});
          }
        }}
        title="Upload references"
        description="Images, videos, GIFs, PDFs and notes. Analysis starts automatically."
        dismissable={false}
        width="max-w-[640px]"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void start()} loading={busy} disabled={files.length === 0}>
              Upload {files.length || ''} file{files.length === 1 ? '' : 's'}
            </Button>
          </>
        }
      >
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <span className="mono-label">Save into</span>
          <FolderPicker folders={folders.data?.folders ?? []} value={destination} onChange={setDestination} />
          {(folders.data?.folders.length ?? 0) === 0 ? (
            <span className="text-[12px] text-warning">Create a folder in the sidebar first.</span>
          ) : null}
        </div>
        <label
          htmlFor="iam-upload-input"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            setFiles((current) => [...current, ...Array.from(event.dataTransfer.files)]);
          }}
          className="block cursor-pointer rounded-[var(--radius-card)] border border-dashed border-border bg-bg/40 px-4 py-8 text-center hover:border-accent/60"
        >
          <Upload size={28} className="mx-auto text-accent" />
          <p className="mt-3 text-sm text-text">Drag files here or click anywhere to choose</p>
          <input
            ref={inputRef}
            id="iam-upload-input"
            data-testid="upload-input"
            type="file"
            multiple
            aria-label="Choose files to upload"
            onChange={(event) => setFiles((current) => [...current, ...Array.from(event.target.files ?? [])])}
            className="sr-only"
          />
          <span className="mt-4 flex justify-center">
            <Button asChild variant="primary" size="sm">
              <span>Choose files</span>
            </Button>
          </span>
          <p className="mt-2 text-[12px] text-muted">
            {files.length ? `${files.length} file${files.length === 1 ? '' : 's'} selected` : 'Images, videos, GIFs, PDFs, notes'}
          </p>
        </label>

        {settings.data?.linksEnabled !== false ? (
          <div className="mt-4 rounded-[var(--radius-control)] border border-border bg-bg/40 p-3">
            <p className="mono-label mb-2">Or paste a link</p>
            <div className="flex gap-2">
              <Input
                type="url"
                value={linkUrl}
                onChange={(event) => setLinkUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && linkUrl.trim() && destination) {
                    void createLink
                      .mutateAsync({ url: linkUrl.trim(), folderId: destination })
                      .then(() => {
                        setLinkUrl('');
                        setOpen(false);
                        pushToast({ title: 'Download started', message: 'It will appear in your library when finished.', tone: 'success' });
                      })
                      .catch((error: Error) =>
                        pushToast({ title: 'Could not start download', message: error.message, tone: 'error' }),
                      );
                  }
                }}
                placeholder="https://youtube.com/watch?v=…"
                aria-label="Link to download"
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={!linkUrl.trim() || !destination || createLink.isPending}
                loading={createLink.isPending}
                onClick={() => {
                  if (!destination) return;
                  void createLink
                    .mutateAsync({ url: linkUrl.trim(), folderId: destination })
                    .then(() => {
                      setLinkUrl('');
                      setOpen(false);
                      pushToast({ title: 'Download started', message: 'It will appear in your library when finished.', tone: 'success' });
                    })
                    .catch((error: Error) =>
                      pushToast({ title: 'Could not start download', message: error.message, tone: 'error' }),
                     );
                 }}
              >
                Download
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-muted">
              YouTube, X, Pinterest, Instagram and more — saved locally, then analysed.
            </p>
          </div>
        ) : (
          <p className="mt-4 text-[12px] text-muted">Link downloads are turned off in Settings.</p>
        )}

        {files.length > 0 ? (
          <div className="mt-4 space-y-2" role="list" aria-label="Selected files">
            {files.map((file, index) => {
              const percent = progress[`${file.name}#${index}`];
              return (
                <div key={`${file.name}-${index}`} className="rounded-control border border-border bg-bg px-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="truncate text-text">{file.name}</span>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      disabled={busy}
                      onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                      className="text-muted hover:text-danger"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  {percent !== undefined ? (
                    <div
                      className="mt-2"
                      role="progressbar"
                      aria-label={`Upload progress for ${file.name}`}
                      aria-valuenow={percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div className="h-1.5 overflow-hidden rounded-full bg-border">
                        <div className="h-full rounded-full bg-accent transition-[width] duration-150" style={{ width: `${percent}%` }} />
                      </div>
                      <p className="mt-1 text-right font-mono text-[10px] text-muted">{percent}%</p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Field label="Title" hint="Optional — inferred from the file name.">
            <Input value={meta.title} onChange={(event) => setMeta({ ...meta, title: event.target.value })} placeholder="Hero shot" />
          </Field>
          <Field label="Tags" hint="Comma-separated.">
            <Input value={meta.tags} onChange={(event) => setMeta({ ...meta, tags: event.target.value })} placeholder="launch, saas" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description" hint="Your agent will thank you for a one-line description.">
              <Textarea rows={2} value={meta.description} onChange={(event) => setMeta({ ...meta, description: event.target.value })} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Why I like it">
              <Textarea rows={2} value={meta.whyILike} onChange={(event) => setMeta({ ...meta, whyILike: event.target.value })} />
            </Field>
          </div>
        </div>
        <p className="mt-3 font-mono text-[11px] text-muted">Per-file limit is configured in Settings.</p>
      </Dialog>
    </>
  );
}
