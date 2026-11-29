import { Check, Clipboard, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type ItemDetail, type ItemType } from '../api/client.js';
import { usePatchItem, useRetryAnalysis, useTrashWithUndo } from '../api/hooks.js';
import { Badge, Chip } from './ui/Chips.js';
import { Button } from './ui/Button.js';
import { ConfirmDialog } from './ui/ConfirmDialog.js';
import { Field, Input, Textarea } from './ui/Input.js';
import { Stars } from './ui/Stars.js';
import { useUiStore } from '../store.js';

const TYPE_LABEL: Record<ItemType, string> = {
  video: 'Video', image: 'Image', gif: 'GIF', pdf: 'PDF', note: 'Note', link: 'Link',
};

export function MetadataPanel({ item }: { item: ItemDetail }) {
  const patch = usePatchItem();
  const retry = useRetryAnalysis();
  const trashWithUndo = useTrashWithUndo();
  const navigate = useNavigate();
  const pushToast = useUiStore((state) => state.pushToast);
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description);
  const [why, setWhy] = useState(item.whyILike);
  const [tagDraft, setTagDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = (field: 'title' | 'description' | 'whyILike', value: string) => {
    if (value === item[field]) return;
    void patch.mutateAsync({ id: item.id, [field]: value }).catch((error: Error) =>
      pushToast({ title: 'Could not save', message: error.message, tone: 'error' }),
    );
  };

  const copy = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value);
    pushToast({ title: `${label} copied`, tone: 'success' });
  };

  const prompt = `Use my reference “${item.title}” (type: ${item.type}${item.description ? `, ${item.description}` : ''}${item.whyILike ? ` — I like it because: ${item.whyILike}` : ''}). First read my taste profile and the folder it lives in, then explain how you'll apply it.`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="accent">{TYPE_LABEL[item.type]}</Badge>
        <Badge tone={item.status === 'approved' ? 'success' : 'warning'}>{item.status}</Badge>
        {item.createdBy === 'agent' ? <Badge tone="info">by {item.agentName ?? 'agent'}</Badge> : null}
        {item.agentWritten ? <Badge tone="warning">agent-written description</Badge> : null}
        {item.analysisStatus === 'failed' ? <Badge tone="danger">analysis failed</Badge> : null}
      </div>

      <Field label="Title">
        <Input value={title} onChange={(event) => setTitle(event.target.value)} onBlur={() => save('title', title)} />
      </Field>
      <Field label="Description" hint="A one-line description helps agents that cannot see images.">
        <Textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} onBlur={() => save('description', description)} />
      </Field>
      <Field label="Why I like it">
        <Textarea rows={3} value={why} onChange={(event) => setWhy(event.target.value)} onBlur={() => save('whyILike', why)} placeholder="Fast cuts, huge type, ends on a single logo…" />
      </Field>

      <div>
        <p className="mono-label mb-2">Rating</p>
        <Stars
          value={item.rating}
          onChange={(rating) => void patch.mutateAsync({ id: item.id, rating })}
        />
      </div>

      <div>
        <p className="mono-label mb-2">Tags</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {item.tags.map((tag) => (
            <Chip
              key={tag}
              onRemove={() => void patch.mutateAsync({ id: item.id, tags: item.tags.filter((candidate) => candidate !== tag) })}
            >
              {tag}
            </Chip>
          ))}
          <Input
            value={tagDraft}
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && tagDraft.trim()) {
                void patch.mutateAsync({ id: item.id, tags: [...item.tags, tagDraft.trim()] });
                setTagDraft('');
              }
            }}
            placeholder="+ add tag"
            aria-label="Add tag"
            className="h-8 w-28 px-2 text-[13px]"
          />
        </div>
      </div>

      {item.dominantColors.length > 0 ? (
        <div>
          <p className="mono-label mb-2">Dominant colors · click to copy</p>
          <div className="flex flex-wrap gap-2">
            {item.dominantColors.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => void copy('Color', color)}
                title={`Copy ${color}`}
                className="h-9 w-9 rounded-control border border-border"
                style={{ backgroundColor: color }}
                aria-label={`Copy color ${color}`}
              />
            ))}
          </div>
        </div>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
        {item.width && item.height ? <><dt className="text-muted">Dimensions</dt><dd className="text-right font-mono text-text">{item.width}×{item.height}</dd></> : null}
        {item.durationSec ? <><dt className="text-muted">Duration</dt><dd className="text-right font-mono text-text">{item.durationSec.toFixed(1)}s</dd></> : null}
        {item.sizeBytes ? <><dt className="text-muted">Size</dt><dd className="text-right font-mono text-text">{(item.sizeBytes / 1024 / 1024).toFixed(1)} MB</dd></> : null}
        <dt className="text-muted">Added</dt>
        <dd className="text-right font-mono text-text">{new Date(item.createdAt).toLocaleDateString()}</dd>
      </dl>

      {item.filePath ? (
        <button type="button" onClick={() => void copy('File path', item.filePath ?? '')} className="flex w-full items-center gap-2 rounded-control border border-border bg-bg p-2 text-left font-mono text-[11px] text-muted hover:text-text">
          <Clipboard size={13} className="shrink-0" />
          <span className="truncate">{item.filePath}</span>
          <Check size={12} className="ml-auto shrink-0 text-accent" />
        </button>
      ) : null}

      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        <Button variant="primary" size="sm" onClick={() => void copy('Agent prompt', prompt)}>
          <Clipboard size={14} /> Copy agent prompt
        </Button>
        {item.sourceUrl ? (
          <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center rounded-control border border-border px-3 font-mono text-[13px] text-muted hover:text-text">
            Source ↗
          </a>
        ) : null}
        {item.analysisStatus === 'failed' ? (
          <Button variant="secondary" size="sm" loading={retry.isPending} onClick={() => void retry.mutateAsync(item.id)}>
            <RefreshCw size={14} /> Retry analysis
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" className="text-danger" onClick={() => setConfirmDelete(true)}>
          <Trash2 size={14} /> Delete
        </Button>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Move this reference to Trash?"
        description="The reference is moved to Trash, not deleted. You can undo this from the toast or restore it in Settings."
        confirmLabel="Move to Trash"
        danger
        onConfirm={async () => {
          await trashWithUndo({
            kind: 'item',
            id: item.id,
            label: item.title,
            remove: () => api.deleteItem(item.id),
            after: () => navigate('/'),
          });
        }}
      />
    </div>
  );
}
