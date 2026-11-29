import { useQuery } from '@tanstack/react-query';
import { BookOpen, Clipboard, Download, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type SkillInfo } from '../api/client.js';
import { useDeleteSkill, useSaveSkill, useSkill, useSkills } from '../api/hooks.js';
import { Button } from '../components/ui/Button.js';
import { Badge } from '../components/ui/Chips.js';
import { focusRing, Input, Textarea } from '../components/ui/Input.js';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.js';
import { useUiStore } from '../store.js';

const STARTER = '# My Skill\n\n## What I want the agent to do\n-\n\n## Rules\n-\n';

export function SkillScreen() {
  const skills = useSkills();
  const pushToast = useUiStore((state) => state.pushToast);
  const [selected, setSelected] = useState('sound-design');
  const [draft, setDraft] = useState('');
  const [newName, setNewName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const detail = useSkill(selected);
  const save = useSaveSkill(selected);
  const remove = useDeleteSkill();

  // A missing user guide is now a 404 (not 200 { missing: true }) — treat it
  // as a new draft so the editor stays usable.
  const missing = Boolean(detail.isError && (detail.error as { status?: number } | null)?.status === 404);
  useEffect(() => {
    if (detail.data && !detail.data.missing) setDraft(detail.data.content);
    else if (detail.data?.missing || missing) setDraft(STARTER);
  }, [detail.data, missing]);

  const current = skills.data?.skills.find((skill) => skill.name === selected);
  const editable = current?.source === 'user' || Boolean(detail.data?.missing) || missing;
  const dirty = draft !== (detail.data?.content ?? STARTER);

  const choose = (name: string) => {
    setSelected(name);
    setDraft('');
  };

  const create = () => {
    const name = newName.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!name) return;
    setNewName('');
    choose(name);
  };

  const copyPrompt = () => {
    void navigator.clipboard.writeText(`Read the editing skill "${selected}" with get_skill, then follow it.`);
    pushToast({ title: 'Agent prompt copied', tone: 'success' });
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 pb-24 pt-6 md:px-6 lg:pb-10">
      <p className="mono-label mb-2 flex items-center gap-2 text-accent"><Sparkles size={13} /> Craft guides</p>
      <h1 tabIndex={-1} className="font-mono text-2xl font-bold text-text outline-none">Skill</h1>
      <p className="mt-1 max-w-2xl text-[13px] leading-5 text-muted">
        These guides tell your agent how to edit well — sound first, readable plans, licensed assets, and no lazy AI-video effects. Add your own rules here and the agent can read them too.
      </p>

      <div className="mt-6 grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section className="rounded-card border border-border bg-surface p-4">
          <div className="mb-3 flex gap-2">
            <Input
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter') create(); }}
              placeholder="new-skill-name"
              aria-label="New skill name"
              className="h-9 font-mono text-[12px]"
            />
            <Button size="sm" variant="secondary" disabled={!newName.trim()} onClick={create} aria-label="Add a new skill">
              <Plus size={14} />
            </Button>
          </div>
          <p className="mono-label mb-2">Your skills</p>
          <SkillList skills={(skills.data?.skills ?? []).filter((skill) => skill.source === 'user')} selected={selected} onChoose={choose} />
          <p className="mono-label mb-2 mt-5">Bundled guides</p>
          <SkillList skills={(skills.data?.skills ?? []).filter((skill) => skill.source === 'bundled')} selected={selected} onChoose={choose} />
          {skills.isLoading ? <p className="py-4 text-[13px] text-muted">Loading guides…</p> : null}
        </section>

        <section className="min-w-0 rounded-card border border-border bg-surface p-4">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
            <div className="min-w-0">
              <h2 className="truncate font-mono text-lg font-semibold text-text">{detail.data?.title ?? selected}</h2>
              <p className="mt-1 text-[13px] text-muted">{detail.data?.description || 'A guide your agent can read through MCP.'}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={copyPrompt}><Clipboard size={14} /> Copy for agent</Button>
              {editable ? (
                <>
                  <Button size="sm" variant="primary" loading={save.isPending} disabled={!dirty} onClick={() => void save.mutateAsync(draft).then(() => pushToast({ title: 'Skill saved', tone: 'success' }))}>Save</Button>
                  <Button size="sm" variant="ghost" aria-label="Delete skill" onClick={() => setConfirmDelete(true)}><Trash2 size={14} /></Button>
                </>
              ) : <Badge tone="info">read only</Badge>}
            </div>
          </div>
          {editable ? (
            <Textarea
              aria-label={`Skill ${selected}`}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              spellCheck={false}
              className="min-h-[460px] w-full font-mono text-[12px] leading-5"
            />
          ) : (
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-control border border-border bg-bg p-4 font-mono text-[12px] leading-5 text-text">{detail.data?.content ?? 'Loading…'}</pre>
          )}
        </section>
      </div>

      <FeelingPicker />

      <AssetFinder />

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this skill?"
        description="The file is removed from your library's skills folder. Bundled guides are never changed."
        danger
        confirmLabel="Delete"
        onConfirm={async () => {
          await remove.mutateAsync(selected);
          setSelected('sound-design');
        }}
      />
    </div>
  );
}

function SkillList({ skills, selected, onChoose }: { skills: SkillInfo[]; selected: string; onChoose: (name: string) => void }) {
  if (skills.length === 0) return <p className="py-2 text-[12px] text-muted">None yet.</p>;
  return (
    <ul className="space-y-1" role="list">
      {skills.map((skill) => (
        <li key={skill.name}>
          <button
            type="button"
            onClick={() => onChoose(skill.name)}
            aria-current={selected === skill.name ? 'true' : undefined}
            className={`w-full rounded-control border px-3 py-2 text-left transition-colors ${
              selected === skill.name ? 'border-accent/60 bg-accent/10' : 'border-transparent hover:border-border hover:bg-raised'
            }`}
          >
            <span className="flex items-center gap-2 font-mono text-[12px] font-semibold text-text">
              <BookOpen size={13} className="shrink-0 text-accent" />
              <span className="truncate">{skill.title}</span>
            </span>
            <span className="mt-1 line-clamp-2 block text-[11px] leading-4 text-muted">{skill.description}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const FEELINGS = [
  { id: 'calm', label: 'Calm and prestigious', note: 'Slow, spacious, expensive', rules: 'Use long shots, near-silence at the open and close, Newsreader + Geist Mono, one coral accent at most.' },
  { id: 'punchy', label: 'Punchy and urgent', note: 'Fast, loud, relentless', rules: 'Cut on every strong beat, keep shots 0.7–1.4 s, use flashes and whip blurs, Archivo + JetBrains Mono.' },
  { id: 'warm', label: 'Warm and human', note: 'Emotional, personal, cinematic', rules: 'Let shots breathe, use faces and hands, Newsreader for the human lines, warm grade and gentle grain.' },
  { id: 'mysterious', label: 'Mysterious', note: 'Slow reveal, tension then release', rules: 'Hold back the music, use darkness and small mono labels, reveal the mark only at the end.' },
] as const;

/** The user's feeling choice becomes a skill the agent reads through get_skill. */
function FeelingPicker() {
  const pushToast = useUiStore((state) => state.pushToast);
  const current = useSkill('edit-feeling');
  const save = useSaveSkill('edit-feeling');
  const content = current.data?.content ?? '';
  const active = FEELINGS.find((feeling) => content.includes(feeling.label))?.id ?? '';

  const choose = (id: (typeof FEELINGS)[number]['id']) => {
    const feeling = FEELINGS.find((entry) => entry.id === id);
    if (!feeling) return;
    void save
      .mutateAsync(
        `# How this edit should feel\n\nChosen feeling: ${feeling.label}\n\n${feeling.note}.\n\n## Rules for the agent\n- ${feeling.rules}\n- Read the reference sound with get_item_audio and match its shape.\n- Show me a plain-language plan before building.\n`,
      )
      .then(() =>
        pushToast({ title: `Feeling saved: ${feeling.label}`, message: 'Your agent will read this before editing.', tone: 'success' }),
      );
  };

  return (
    <section className="mt-6 rounded-card border border-border bg-surface p-5">
      <h2 className="mono-label mb-1 flex items-center gap-2"><Sparkles size={14} /> How should the edit feel?</h2>
      <p className="mb-4 text-[13px] text-muted">
        Sound measurements cannot tell an agent how a person feels. Pick once here and it becomes a skill your agent reads before every edit.
      </p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {FEELINGS.map((feeling) => (
          <button
            key={feeling.id}
            type="button"
            onClick={() => choose(feeling.id)}
            aria-pressed={active === feeling.id}
            className={`rounded-control border p-3 text-left transition-colors ${
              active === feeling.id ? 'border-accent bg-accent/10' : 'border-border bg-bg hover:border-accent/40'
            }`}
          >
            <span className="block font-mono text-[12px] font-semibold text-text">{feeling.label}</span>
            <span className="mt-1 block text-[11px] leading-4 text-muted">{feeling.note}</span>
          </button>
        ))}
      </div>
      {active ? <p className="mono-label mt-3 text-accent">Saved as the skill “edit-feeling”.</p> : null}
    </section>
  );
}

function AssetFinder() {
  const pushToast = useUiStore((state) => state.pushToast);
  const [kind, setKind] = useState<'image' | 'audio' | 'font' | 'text'>('audio');
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState('');
  const [license, setLicense] = useState('cc0,pdm');
  const result = useQuery({
    queryKey: ['assets', kind, term, license],
    queryFn: () => api.searchAssets(kind, term, license),
    enabled: term.trim().length > 0,
  });

  return (
    <section className="mt-6 rounded-card border border-border bg-surface p-5">
      <div className="mb-1 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="mono-label mb-1 flex items-center gap-2"><Download size={14} /> Free assets for your edit</h2>
          <p className="text-[13px] text-muted">Search Openverse for licensed images and sound. Nothing is downloaded until your agent uses a result.</p>
        </div>
        <div className="flex gap-1">
          {(['audio', 'image', 'font', 'text'] as const).map((value) => (
            <button key={value} type="button" onClick={() => setKind(value)} aria-pressed={kind === value}
              className={`rounded-control px-3 py-1.5 font-mono text-[12px] uppercase ${kind === value ? 'bg-accent/15 text-accent' : 'bg-bg text-muted hover:text-text'}`}>
              {value}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') setTerm(query.trim()); }}
            placeholder={
              kind === 'audio'
                ? 'soft cinematic pulse'
                : kind === 'font'
                  ? 'warm serif'
                  : kind === 'text'
                    ? 'closing line'
                    : 'paper texture'
            }
            aria-label="Search free assets" className="pl-9" />
        </div>
        <select value={license} onChange={(event) => setLicense(event.target.value)} aria-label="Licence filter"
          className={`h-10 rounded-control border border-border bg-bg px-3 font-mono text-[12px] text-text ${focusRing}`}>
          <option value="cc0,pdm">Public domain / CC0</option>
          <option value="by">Attribution required</option>
          <option value="cc0,pdm,by">All free licences</option>
        </select>
        <Button variant="secondary" disabled={!query.trim()} onClick={() => setTerm(query.trim())}>Search</Button>
      </div>
      {result.isError ? <p role="alert" className="mt-4 text-[13px] text-danger">{(result.error as Error).message}</p> : null}
      {result.data ? (
        <>
          <p className="mono-label mt-5">{result.data.total} result(s) · {result.data.note}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {result.data.results.map((asset) => {
              const font = 'family' in asset ? asset : null;
              const text = 'usage' in asset ? asset : null;
              const media = 'attribution' in asset ? asset : null;
              const name = font?.family ?? text?.title ?? media?.title ?? 'Asset';
              const key = font?.family ?? text?.id ?? media?.id ?? name;
              return (
                <article key={key} className="min-w-0 rounded-control border border-border bg-bg p-3">
                  {media?.thumbnail ? (
                    <img src={media.thumbnail} alt={media.title} loading="lazy" className="mb-2 aspect-video w-full rounded-thumb object-cover" />
                  ) : null}
                  {media && kind === 'audio' && media.url ? (
                    <audio controls src={media.url} className="mb-2 w-full" preload="none" />
                  ) : null}
                  <p className="truncate font-mono text-[12px] font-semibold text-text">{name}</p>
                  {font ? (
                    <>
                      <p className="mono-label mt-1 text-accent">{font.kind} · {font.mood}</p>
                      <p className="mt-2 text-[15px] text-text" style={{ fontFamily: font.family }}>{font.sample}</p>
                      <p className="mt-1 text-[11px] leading-4 text-muted">Pairs with {font.pairsWith.join(', ')} · weights {font.weights.join('/')} · free licence bundled</p>
                    </>
                  ) : null}
                  {text ? (
                    <>
                      <p className="mono-label mt-1 text-accent">{text.mood}</p>
                      <p className="mt-2 font-mono text-[13px] text-text">{text.text}</p>
                      <p className="mt-1 text-[11px] leading-4 text-muted">{text.usage}</p>
                    </>
                  ) : null}
                  {media ? <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-muted">{media.attribution}</p> : null}
                  <div className="mt-2 flex gap-2">
                    {media?.url ? (
                      <a href={media.url} target="_blank" rel="noopener noreferrer" className="font-mono text-[11px] text-accent hover:underline">Open ↗</a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        const snippet = font
                          ? `get_assets({ kind: "font", query: "${font.family}" })`
                          : text
                            ? `get_assets({ kind: "text", query: "${text.title}" })`
                            : `get_${kind === 'audio' ? 'audio_' : ''}assets({ query: "${name}" })`;
                        void navigator.clipboard.writeText(snippet);
                        pushToast({ title: 'Tool call copied', tone: 'success' });
                      }}
                      className="font-mono text-[11px] text-accent-2 hover:underline"
                    >
                      Copy tool call
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : null}
    </section>
  );
}
