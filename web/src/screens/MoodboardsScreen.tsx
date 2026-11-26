import { ArrowLeft, Clipboard, FolderHeart, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { ItemSummary } from '../api/client.js';
import {
  useAddBoardItem,
  useBoard,
  useBoards,
  useCreateBoard,
  useItems,
  useRemoveBoardItem,
  useReorderBoard,
} from '../api/hooks.js';
import { Button } from '../components/ui/Button.js';
import { Input } from '../components/ui/Input.js';
import { Dialog } from '../components/ui/Dialog.js';
import { EmptyState } from '../components/ui/EmptyState.js';
import { Thumb } from '../components/ui/Thumb.js';
import { useUiStore } from '../store.js';

export function MoodboardsScreen() {
  const { id } = useParams();
  return id ? <BoardCanvas id={id} /> : <BoardList />;
}

function BoardList() {
  const boards = useBoards();
  const create = useCreateBoard();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-24 pt-6 md:px-6 lg:pb-10">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <p className="mono-label mb-2 text-accent">Projects</p>
          <h1 className="font-mono text-2xl font-bold text-text">Moodboards</h1>
          <p className="mt-1 text-[13px] text-muted">Group references for a project and let your agent fetch them in one call.</p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setOpen(true)}><Plus size={15} /> New moodboard</Button>
      </div>

      {boards.data?.moodboards.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {boards.data.moodboards.map((board) => (
            <button key={board.id} type="button" onClick={() => navigate(`/moodboards/${board.id}`)}
              className="rounded-card border border-border bg-surface p-5 text-left transition-colors hover:border-accent/40 hover:bg-raised">
              <FolderHeart size={22} className="text-accent" />
              <p className="mt-4 truncate font-mono text-[15px] font-semibold text-text">{board.name}</p>
              <p className="mt-1 line-clamp-2 text-[13px] text-muted">{board.description || 'No description.'}</p>
              <p className="mono-label mt-4">{board.itemCount} references</p>
            </button>
          ))}
        </div>
      ) : (
        <EmptyState title="No moodboards yet" message="Create a board to gather references for a specific project." action={<Button variant="primary" onClick={() => setOpen(true)}>Create a board</Button>} />
      )}

      <Dialog open={open} onOpenChange={setOpen} title="New moodboard" description="Name the project this board is for."
        footer={<><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="primary" disabled={!name.trim()} loading={create.isPending} onClick={() => void create.mutateAsync({ name: name.trim(), description }).then(() => { setOpen(false); setName(''); setDescription(''); })}>Create</Button></>}>
        <div className="space-y-4">
          <Input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="Launch campaign" aria-label="Moodboard name" />
          <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Short description (optional)" aria-label="Moodboard description" />
        </div>
      </Dialog>
    </div>
  );
}

function BoardCanvas({ id }: { id: string }) {
  const board = useBoard(id);
  const items = useItems({ limit: 100 });
  const add = useAddBoardItem(id);
  const remove = useRemoveBoardItem(id);
  const reorder = useReorderBoard(id);
  const navigate = useNavigate();
  const pushToast = useUiStore((state) => state.pushToast);
  const [adding, setAdding] = useState(false);
  const [draggedOver, setDraggedOver] = useState(false);

  const members = board.data?.items ?? [];
  const available = (items.data?.items ?? []).filter((item) => !members.some((member) => member.itemId === item.id));

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= members.length) return;
    const ids = members.map((member) => member.itemId);
    [ids[index], ids[target]] = [ids[target] ?? '', ids[index] ?? ''];
    void reorder.mutateAsync(ids);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 pb-24 pt-5 md:px-6 lg:pb-10">
      <button type="button" onClick={() => navigate('/moodboards')} className="mb-4 inline-flex items-center gap-2 font-mono text-[12px] text-muted hover:text-text">
        <ArrowLeft size={15} /> All moodboards
      </button>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-mono text-2xl font-bold text-text">{board.data?.name ?? 'Loading…'}</h1>
          <p className="mt-1 text-[13px] text-muted">{board.data?.description || 'No description.'}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}><Plus size={14} /> Add references</Button>
          <Button size="sm" variant="primary" onClick={() => void pushToast({ title: 'Prompt copied', message: 'Paste it into your agent.', tone: 'success' })}>
            <Clipboard size={14} /> Copy agent prompt
          </Button>
        </div>
      </div>

      {members.length === 0 ? (
        <div
          onDragOver={(event) => { event.preventDefault(); setDraggedOver(true); }}
          onDragLeave={() => setDraggedOver(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDraggedOver(false);
            const itemId = event.dataTransfer.getData('text/item-id');
            if (itemId) void add.mutateAsync({ itemId });
          }}
          className={`flex min-h-[360px] items-center justify-center rounded-card border-2 border-dashed text-center transition-colors ${draggedOver ? 'border-accent bg-accent/5' : 'border-border'}`}
        >
          <div>
            <FolderHeart size={36} className="mx-auto text-muted" />
            <p className="mt-4 font-mono text-sm text-text">Drag references here to build a moodboard.</p>
            <Button size="sm" variant="secondary" className="mt-4" onClick={() => setAdding(true)}>Choose from library</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {members.map((member, index) => (
            <article key={member.itemId} draggable onDragStart={(event) => event.dataTransfer.setData('text/item-id', member.itemId)}
              onDragOver={(event) => { event.preventDefault(); setDraggedOver(true); }}
              onDragLeave={() => setDraggedOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDraggedOver(false);
                const dragged = event.dataTransfer.getData('text/item-id');
                if (!dragged || dragged === member.itemId) return;
                const ids = members.map((entry) => entry.itemId);
                const from = ids.indexOf(dragged);
                ids.splice(from, 1);
                ids.splice(index, 0, dragged);
                void reorder.mutateAsync(ids);
              }}
              className={`group rounded-card border bg-surface p-3 ${draggedOver ? 'border-accent' : 'border-border'}`}>
              <Thumb path={member.thumbnailPath} alt={member.title ?? 'Reference'} fallbackLabel={member.type ?? 'item'} className="aspect-video w-full rounded-thumb object-cover" />
              <p className="mt-2 truncate font-mono text-[13px] text-text">{member.title ?? member.itemId.slice(0, 8)}</p>
              <p className="mt-1 line-clamp-2 text-[12px] text-muted">{member.note || 'No note.'}</p>
              <div className="mt-2 flex gap-1">
                <Button size="sm" variant="ghost" iconOnly aria-label="Move earlier" disabled={index === 0} onClick={() => move(index, -1)}>↑</Button>
                <Button size="sm" variant="ghost" iconOnly aria-label="Move later" disabled={index === members.length - 1} onClick={() => move(index, 1)}>↓</Button>
                <Button size="sm" variant="ghost" iconOnly aria-label="Remove from board" className="ml-auto text-danger" onClick={() => void remove.mutateAsync(member.itemId)}><Trash2 size={14} /></Button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={adding} onOpenChange={setAdding} title="Add references" description="Pick items from your library to add to this board.">
        <div className="max-h-[50vh] space-y-1 overflow-y-auto">
          {available.length === 0 ? <p className="py-6 text-center text-sm text-muted">Every reference is already on this board.</p> : null}
          {available.map((item: ItemSummary) => (
            <button key={item.id} type="button" onClick={() => void add.mutateAsync({ itemId: item.id }).then(() => setAdding(false))}
              className="flex w-full items-center gap-3 rounded-control border border-border p-2 text-left hover:border-accent/40">
              <span className="h-10 w-16 shrink-0 overflow-hidden rounded bg-raised">
                <Thumb path={item.thumbnailPath} alt="" fallbackLabel={item.type} className="h-full w-full object-cover" />
              </span>
              <span className="truncate font-mono text-[13px] text-text">{item.title}</span>
              <Plus size={14} className="ml-auto text-accent" />
            </button>
          ))}
        </div>
      </Dialog>
    </div>
  );
}
