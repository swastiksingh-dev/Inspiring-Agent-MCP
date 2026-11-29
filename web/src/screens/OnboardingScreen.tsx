import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Clipboard,
  Film,
  LayoutGrid,
  Palette,
  Sparkles,
  Upload,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useCreateFolder, useFolders, useHealth } from '../api/hooks.js';
import { AsciiHero } from '../motion/AsciiHero.js';
import { Mascot, type MascotState } from '../motion/Mascot.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import { checkDraw, floatUp, onboardStage } from '../motion/variants.js';
import { StoragePicker } from '../components/StoragePicker.js';
import { Button } from '../components/ui/Button.js';
import { Input } from '../components/ui/Input.js';
import { useUiStore } from '../store.js';

const PACKS = [
  { name: 'Launch Videos', icon: Film, hint: 'Cuts, pacing, endings' },
  { name: 'UI Screens', icon: LayoutGrid, hint: 'Layouts and details' },
  { name: 'Motion', icon: Zap, hint: 'Transitions and timing' },
  { name: 'Photography', icon: Camera, hint: 'Light and composition' },
  { name: 'Branding', icon: Palette, hint: 'Marks and palettes' },
] as const;

const SNIPPETS: Record<string, string> = {
  OpenCode: `{
  "mcp": {
    "servers": {
      "inspiring-agent": {
        "type": "local",
        "command": ["npx", "-y", "@swastiksinghdev/inspiring-agent-mcp", "--stdio"]
      }
    }
  }
}`,
  'Claude Code': `claude mcp add --transport http inspiring-agent http://localhost:4747/mcp`,
  Cursor: `{
  "mcpServers": {
    "inspiring-agent": { "url": "http://localhost:4747/mcp" }
  }
}`,
};

export function OnboardingScreen() {
  const navigate = useNavigate();
  const reduced = useMotionPreference();
  const create = useCreateFolder();
  const folders = useFolders(undefined, 10);
  const health = useHealth();
  const pushToast = useUiStore((state) => state.pushToast);
  const [step, setStep] = useState(0);
  const [storagePath, setStoragePath] = useState('');
  const [moving, setMoving] = useState(false);
  const [direction, setDirection] = useState(1);
  const [chosen, setChosen] = useState<string[]>([]);
  const [custom, setCustom] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState(0);
  const [client, setClient] = useState('OpenCode');
  const [copied, setCopied] = useState(false);
  const [hop, setHop] = useState(false);

  useEffect(() => {
    if (health.data?.homeDir && !storagePath) setStoragePath(health.data.homeDir);
  }, [health.data?.homeDir, storagePath]);

  const toggle = (name: string) => {
    setChosen((current) =>
      current.includes(name) ? current.filter((value) => value !== name) : [...current, name],
    );
    if (!reduced) {
      setHop(true);
      window.setTimeout(() => setHop(false), 520);
    }
  };

  const finish = () => {
    localStorage.setItem('iam-onboarded', '1');
    navigate('/');
  };

  const upload = async () => {
    if (files.length === 0 || uploading) return;
    setUploading(true);
    let folderId = folders.data?.folders[0]?.id;
    try {
      if (!folderId) {
        const created = await create.mutateAsync({ name: 'References' });
        folderId = created.id;
      }
      let count = 0;
      for (const file of files) {
        const form = new FormData();
        form.append('folderId', folderId);
        form.append('files[]', file);
        form.append('description', 'Saved during onboarding.');
        const result = await api.upload(form);
        count += result.items.length;
      }
      setUploaded(count);
      pushToast({ title: `${count} reference${count === 1 ? '' : 's'} added`, tone: 'success' });
    } catch (error) {
      pushToast({ title: 'Upload failed', message: (error as Error).message, tone: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const next = async () => {
    if (step === 0) {
      const target = storagePath.trim();
      if (!target) {
        pushToast({ title: 'Choose a storage location', message: 'Paste a full path or use Browse…', tone: 'error' });
        return;
      }
      if (target !== health.data?.homeDir) {
        setMoving(true);
        try {
          await api.moveLibrary(target);
          await health.refetch();
          pushToast({ title: 'Storage location set', message: 'Your library has been moved there.', tone: 'success' });
        } catch (error) {
          pushToast({ title: 'Could not move the library', message: (error as Error).message, tone: 'error' });
          setMoving(false);
          return;
        }
        setMoving(false);
      }
    }
    if (step === 1 && chosen.length > 0) {
      try {
        for (const name of chosen) await create.mutateAsync({ name });
        pushToast({ title: `${chosen.length} categories created`, tone: 'success' });
      } catch (error) {
        pushToast({ title: 'Could not create categories', message: (error as Error).message, tone: 'error' });
      }
    }
    if (step < 3) {
      setDirection(1);
      setStep((value) => value + 1);
    } else finish();
  };

  const mascotState: MascotState = hop ? 'hop' : step === 3 && copied ? 'surprised' : 'idle';

  return (
    <div className="relative min-h-screen overflow-hidden bg-bg">
      <AsciiHero className="opacity-60" />
      <div className="pointer-events-none absolute -left-32 top-20 h-96 w-96 rounded-full bg-accent/10 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 bottom-10 h-96 w-96 rounded-full bg-accent-2/10 blur-3xl" />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1080px] flex-col px-4 py-6 md:px-8">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/assets/logo-mark.svg" alt="" className="h-8 w-8" />
            <div>
              <p className="font-mono text-[12px] font-bold tracking-tight text-text">INSPIRING AGENT</p>
              <p className="mono-label">Setup · give your agent taste</p>
            </div>
          </div>
          <button type="button" onClick={finish} className="font-mono text-[12px] text-muted hover:text-text">
            Skip for now
          </button>
        </div>

        <div className="mb-7 flex items-center gap-2" aria-label="Setup progress">
          {['Storage', 'Categories', 'Reference', 'Connect'].map((label, index) => (
            <div key={label} className="flex flex-1 items-center gap-2">
              <div className="flex-1">
                <div className="h-1 overflow-hidden rounded-full bg-border">
                  <motion.div
                    className="h-full bg-accent"
                    initial={false}
                    animate={{ width: index <= step ? '100%' : '0%' }}
                    transition={{ duration: reduced ? 0 : 0.5, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
                <p className={`mono-label mt-2 ${index <= step ? 'text-accent' : ''}`}>
                  {String(index + 1).padStart(2, '0')} · {label}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-1 items-center justify-center pb-8">
          <div className="w-full max-w-[840px] overflow-hidden rounded-[20px] border border-border bg-surface/95 shadow-[0_30px_80px_rgba(0,0,0,0.55)] backdrop-blur">
            <div className="relative flex items-center gap-5 border-b border-border px-6 py-5 md:px-8">
              <div className="absolute inset-0 ascii-band opacity-60" />
              <div className="relative grid h-[96px] w-[96px] shrink-0 place-items-center">
                {!reduced ? (
                  <>
                    <span className="onboard-ring absolute inset-0 rounded-full border border-dashed border-accent/30" />
                    {[0, 1, 2, 3, 4].map((index) => (
                      <span
                        key={index}
                        className="onboard-particle absolute h-1 w-1 rounded-full bg-accent"
                        style={{
                          left: `${12 + index * 19}%`,
                          top: `${18 + (index % 3) * 26}%`,
                          animationDelay: `${index * 0.7}s`,
                        }}
                      />
                    ))}
                  </>
                ) : null}
                <motion.div
                  className="relative"
                  animate={reduced ? undefined : { y: [0, -5, 0], rotate: [-2, 2, -2] }}
                  transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                >
                  <Mascot state={mascotState} size={78} noCelebrate />
                </motion.div>
              </div>
              <div className="relative min-w-0">
                <p className="mono-label mb-1 text-accent">Step {step + 1} of 4</p>
                <h1 tabIndex={-1} className="font-mono text-xl font-bold leading-7 text-text outline-none md:text-2xl">
                  {[
                    'Choose your storage location',
                    'Name your first categories',
                    'Add your first reference',
                    'Connect your agent',
                  ][step]}
                </h1>
                <p className="mt-1 text-[13px] leading-5 text-muted">
                  {[
                    'This is where videos, folders, notes and data will live.',
                    'Folders become real folders on disk, each with its own taste.md.',
                    'A single good reference is enough to teach your agent your taste.',
                    'Paste this into your agent so it can read your library.',
                  ][step]}
                </p>
              </div>
            </div>

            <AnimatePresence mode="wait" custom={direction} initial={false}>
              <motion.div
                key={step}
                custom={direction}
                variants={onboardStage}
                initial={reduced ? false : 'enter'}
                animate="center"
                exit="exit"
                className="px-6 py-7 md:px-8"
              >
                {step === 0 ? (
                  <div>
                    <motion.div variants={floatUp} className="rounded-[var(--radius-card)] border border-border bg-bg p-4">
                      <p className="mono-label mb-2 text-muted">Library folder</p>
                      <StoragePicker value={storagePath} onChange={setStoragePath} busy={moving} />
                      <div className="mt-4 grid gap-2 font-mono text-[11px] text-muted sm:grid-cols-2">
                        <span className="rounded-control border border-border px-3 py-2">library/ · videos, images, notes</span>
                        <span className="rounded-control border border-border px-3 py-2">inbox/ · agent saves to approve</span>
                        <span className="rounded-control border border-border px-3 py-2">index.db · searchable data</span>
                        <span className="rounded-control border border-border px-3 py-2">backups/ · one-click archives</span>
                      </div>
                      <p className="mt-3 text-[12px] leading-5 text-muted">
                        Anything already in your library is moved across — nothing is deleted. Your choice is remembered on the next start.
                      </p>
                    </motion.div>
                  </div>
                ) : null}

                {step === 1 ? (
                  <div>
                    <motion.p variants={floatUp} className="mb-4 text-sm text-muted">
                      Pick a few starter packs, or create your own.
                    </motion.p>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {PACKS.map(({ name, icon: Icon, hint }) => {
                        const active = chosen.includes(name);
                        return (
                          <motion.button
                            key={name}
                            type="button"
                            variants={floatUp}
                            whileHover={reduced ? undefined : { y: -2, scale: 1.02 }}
                            whileTap={reduced ? undefined : { scale: 0.97 }}
                            onClick={() => toggle(name)}
                            aria-pressed={active}
                            className={`relative flex flex-col items-start gap-2 rounded-[var(--radius-control)] border p-3 text-left transition-colors ${
                              active
                                ? 'border-accent bg-accent/10 text-text'
                                : 'border-border bg-bg text-muted hover:border-accent/40'
                            }`}
                          >
                            <span className="flex w-full items-center justify-between">
                              <Icon size={18} className={active ? 'text-accent' : 'text-muted'} />
                              <AnimatePresence>
                                {active ? (
                                  <motion.span variants={checkDraw} initial="hidden" animate="visible" exit="hidden">
                                    <Check size={14} className="text-accent" />
                                  </motion.span>
                                ) : null}
                              </AnimatePresence>
                            </span>
                            <span className="font-mono text-[13px] font-semibold text-text">{name}</span>
                            <span className="text-[11px] leading-4 text-muted">{hint}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                    <motion.div variants={floatUp} className="mt-5 flex gap-2">
                      <Input
                        value={custom}
                        onChange={(event) => setCustom(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && custom.trim()) {
                            toggle(custom.trim());
                            setCustom('');
                          }
                        }}
                        placeholder="Or name your own category…"
                        aria-label="Custom category name"
                      />
                      <Button
                        variant="secondary"
                        disabled={!custom.trim()}
                        onClick={() => {
                          toggle(custom.trim());
                          setCustom('');
                        }}
                      >
                        Add
                      </Button>
                    </motion.div>
                    <motion.p variants={floatUp} className="mt-3 font-mono text-[11px] text-muted">
                      {chosen.length} selected · you can add more later.
                    </motion.p>
                  </div>
                ) : null}

                {step === 2 ? (
                  <div>
                    <motion.label
                      variants={floatUp}
                      onDragOver={(event) => {
                        event.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={(event) => {
                        event.preventDefault();
                        setDragging(false);
                        const dropped = Array.from(event.dataTransfer.files ?? []);
                        if (dropped.length > 0) setFiles((current) => [...current, ...dropped]);
                      }}
                      className={`flex cursor-pointer flex-col items-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed bg-bg/60 px-6 py-10 text-center transition-colors focus-within:border-accent ${
                        dragging ? 'border-accent bg-accent/5' : 'border-border hover:border-accent'
                      }`}
                    >
                      <input
                        type="file"
                        multiple
                        aria-label="Choose reference files"
                        className="sr-only"
                        onChange={(event) =>
                          setFiles((current) => [...current, ...Array.from(event.target.files ?? [])])
                        }
                      />
                      <motion.span
                        className="flex h-14 w-14 items-center justify-center rounded-full bg-accent/10 text-accent"
                        animate={reduced ? undefined : { y: [0, -5, 0] }}
                        transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                      >
                        <Upload size={24} />
                      </motion.span>
                      <span className="font-mono text-sm font-semibold text-text">Drop a file or click to choose</span>
                      <span className="text-[12px] text-muted">Images, videos, GIFs, PDFs or notes · analysis runs automatically</span>
                    </motion.label>
                    <AnimatePresence>
                      {files.length > 0 ? (
                        <motion.div
                          initial={reduced ? false : { opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="mt-4 space-y-2"
                        >
                          {files.map((file) => (
                            <div key={file.name} className="flex items-center gap-2 rounded-control border border-border bg-bg px-3 py-2 font-mono text-[12px] text-text">
                              <Check size={13} className="text-success" />
                              <span className="truncate">{file.name}</span>
                            </div>
                          ))}
                          <Button size="sm" variant="primary" loading={uploading} onClick={() => void upload()}>
                            {uploaded > 0 ? 'Add more' : 'Upload now'}
                          </Button>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                    <motion.p variants={floatUp} className="mt-4 text-[12px] text-muted">
                      Add a one-line description later — your agent will thank you. You can skip this step.
                    </motion.p>
                  </div>
                ) : null}

                {step === 3 ? (
                  <div>
                    <motion.div variants={floatUp} className="mb-4 flex gap-1 border-b border-border">
                      {Object.keys(SNIPPETS).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setClient(key)}
                          className={`px-3 py-2 font-mono text-[12px] ${
                            client === key ? 'border-b-2 border-accent text-accent' : 'text-muted hover:text-text'
                          }`}
                        >
                          {key}
                        </button>
                      ))}
                    </motion.div>
                    <motion.pre variants={floatUp} className="overflow-x-auto rounded-[var(--radius-control)] border border-border bg-bg p-4 font-mono text-[12px] leading-5 text-text">
                      {SNIPPETS[client]}
                    </motion.pre>
                    <motion.div variants={floatUp} className="mt-4 flex items-center gap-3">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          void navigator.clipboard.writeText(SNIPPETS[client]);
                          setCopied(true);
                          if (!reduced) {
                            setHop(true);
                            window.setTimeout(() => setHop(false), 520);
                          }
                        }}
                      >
                        {copied ? <Check size={14} className="text-success" /> : <Clipboard size={14} />}
                        {copied ? 'Copied' : 'Copy snippet'}
                      </Button>
                      <span className="font-mono text-[11px] text-muted">
                        Agent should call <code className="text-accent">get_taste_profile</code> first.
                      </span>
                    </motion.div>
                  </div>
                ) : null}
              </motion.div>
            </AnimatePresence>

            <div className="flex items-center justify-between gap-3 border-t border-border px-6 py-4 md:px-8">
              {step > 0 ? (
                <Button variant="ghost" size="sm" onClick={() => { setDirection(-1); setStep((value) => value - 1); }}>
                  <ArrowLeft size={14} /> Back
                </Button>
              ) : (
                <span className="font-mono text-[11px] text-muted">Takes about a minute</span>
              )}
              <Button variant="primary" loading={moving || (step === 1 && create.isPending)} onClick={() => void next()} className="group">
                {step === 3 ? 'Done — open the library' : 'Continue'}
                <motion.span
                  className="inline-flex"
                  animate={reduced ? undefined : { x: [0, 3, 0] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                >
                  <ArrowRight size={15} />
                </motion.span>
              </Button>
            </div>
          </div>
        </div>

        <p className="flex items-center justify-center gap-2 pb-2 font-mono text-[11px] text-muted">
          <Sparkles size={12} className="text-accent" /> Everything stays on your machine. No account, no telemetry.
        </p>
      </div>
    </div>
  );
}
