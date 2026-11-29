import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUp,
  History,
  LoaderCircle,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, type ItemSummary } from '../api/client.js';
import { aiApi, streamAiChat, type AiEvent, type AiProposal, type AiQuestion } from '../api/ai.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import {
  aiMessage,
  contextChip,
  panelSlide,
  quickStagger,
  toolChip,
} from '../motion/variants.js';
import { useUiStore } from '../store.js';
import { Markdown } from './Markdown.js';
import { EditProposalCard } from './ai/EditProposalCard.js';
import { McqCard } from './ai/McqCard.js';
import { PlanCard } from './ai/PlanCard.js';
import { Button } from './ui/Button.js';
import { focusRing } from './ui/Input.js';

interface Entry {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  content: string;
  thinking?: string;
  toolCalls?: Array<{ id: string; name: string; input: Record<string, unknown> }>;
  toolCallId?: string;
  toolName?: string;
  question?: AiQuestion;
  proposal?: AiProposal;
  status?: 'pending' | 'applied' | 'discarded';
  plan?: { steps: string[]; done: number };
  compacted?: number;
  undoToken?: string | null;
  stopped?: boolean;
}

interface Session {
  id: string;
  title: string;
  updatedAt: number;
  entries: Entry[];
}

const SESSIONS_KEY = 'iam-ai-chats';
const ACTIVE_KEY = 'iam-ai-active';
const CONTEXT_KEY = 'iam-ai-context';
const QUICK = [
  { label: 'Interview me about this folder', prompt: 'Interview me about this folder with a few multiple-choice questions, then draft its taste.md.' },
  { label: 'Interview me about this video', prompt: 'Look at the selected video and ask me what I like about it, then draft taste notes and comments.' },
  { label: 'Summarise my references', prompt: 'Summarise the references in my current context and tell me what my taste seems to be.' },
  { label: 'Diagnose a failed analysis', prompt: 'Check my system status and tell me how to fix any failed analysis jobs.' },
];

function nextId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function loadSessions(): Session[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY) ?? localStorage.getItem('iam-ai-chat');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Session[] | Entry[];
    if (Array.isArray(parsed) && parsed.length && 'entries' in (parsed[0] as Session)) {
      return parsed as Session[];
    }
    if (Array.isArray(parsed)) {
      return [{ id: nextId(), title: 'Previous chat', updatedAt: Date.now(), entries: parsed as Entry[] }];
    }
  } catch {
    // A corrupt history never blocks the panel.
  }
  return [];
}

export function AiChatPanel() {
  const open = useUiStore((state) => state.aiPanelOpen);
  const setOpen = useUiStore((state) => state.setAiPanelOpen);
  const pushToast = useUiStore((state) => state.pushToast);
  const reduced = useMotionPreference();
  const location = useLocation();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionId, setSessionId] = useState('');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<Record<string, AbortController>>({});
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [contextLabel, setContextLabel] = useState('Whole library');
  const [showHistory, setShowHistory] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [savedContext, setSavedContext] = useState<{ folderId?: string; itemId?: string } | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionItems, setMentionItems] = useState<ItemSummary[]>([]);
  const [mentions, setMentions] = useState<Array<{ id: string; title: string }>>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const busy = Object.keys(pending).length > 0;

  const match = /^\/(item|folder)\/([^/]+)/.exec(location.pathname);
  const context = match?.[1] === 'item' ? { itemId: match[2] } : match?.[1] === 'folder' ? { folderId: match[2] } : undefined;

  useEffect(() => {
    void aiApi.settings().then((settings) => setConfigured(settings.configured)).catch(() => setConfigured(false));
    const saved = loadSessions();
    setSessions(saved);
    const activeId = localStorage.getItem(ACTIVE_KEY);
    const active = saved.find((session) => session.id === activeId) ?? saved[0];
    if (active) {
      setSessionId(active.id);
      setEntries(active.entries);
    }
    try {
      const raw = localStorage.getItem(CONTEXT_KEY);
      if (raw) setSavedContext(JSON.parse(raw) as { folderId?: string; itemId?: string });
    } catch {
      // Ignore a corrupt saved context.
    }
    void api.listItems({ limit: 100 }).then((result) => setMentionItems(result.items)).catch(() => undefined);
  }, []);

  useEffect(() => {
    setContextLabel(context?.itemId ? 'Selected reference' : context?.folderId ? 'Current folder' : 'Whole library');
  }, [context?.itemId, context?.folderId]);

  useEffect(() => {
    const active = context ?? savedContext;
    if (active?.itemId || active?.folderId) {
      localStorage.setItem(CONTEXT_KEY, JSON.stringify(active));
    }
  }, [context?.itemId, context?.folderId, savedContext]);

  // Persist the active conversation. Debounced so streaming tokens do not thrash storage.
  useEffect(() => {
    if (!entries.length) return;
    const timer = window.setTimeout(() => {
      setSessions((current) => {
        const id = sessionId || nextId();
        if (!sessionId) setSessionId(id);
        const title = entries.find((entry) => entry.role === 'user')?.content.slice(0, 48) ?? 'New chat';
        const nextSession: Session = { id, title, updatedAt: Date.now(), entries: entries.slice(-60) };
        const others = current.filter((session) => session.id !== id);
        const updated = [nextSession, ...others].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 15);
        localStorage.setItem(SESSIONS_KEY, JSON.stringify(updated));
        localStorage.setItem(ACTIVE_KEY, id);
        return updated;
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [entries, sessionId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }, [entries, reduced]);

  const patchEntry = (id: string, change: (entry: Entry) => Entry) =>
    setEntries((current) => current.map((entry) => (entry.id === id ? change(entry) : entry)));

  const send = async (text: string, answer?: { questionId: string; values: string[] }): Promise<void> => {
    if (!text.trim()) return;
    const assistantId = nextId();
    const controller = new AbortController();
    setPending((current) => ({ ...current, [assistantId]: controller }));
    setEntries((current) => [
      ...current.slice(-59),
      { id: nextId(), role: 'user', content: text.trim() },
      { id: assistantId, role: 'assistant', content: '' },
    ]);
    const history = entries.slice(-59).map((entry) => ({
      role: entry.role,
      content: entry.content,
      ...(entry.toolCalls ? { toolCalls: entry.toolCalls } : {}),
      ...(entry.toolCallId ? { toolCallId: entry.toolCallId, toolName: entry.toolName } : {}),
    }));
    try {
      await streamAiChat(
        {
          messages: history,
          context: {
            ...(context ?? savedContext ?? {}),
            itemIds: mentions.map((mention) => mention.id),
          },
          ...(answer ? { answer } : {}),
        },
        (event: AiEvent) => {
          if (controller.signal.aborted) return;
          if (event.type === 'token') {
            patchEntry(assistantId, (entry) => ({ ...entry, content: entry.content + event.text }));
          } else if (event.type === 'thinking') {
            patchEntry(assistantId, (entry) => ({ ...entry, thinking: (entry.thinking ?? '') + event.text }));
          } else if (event.type === 'tool_done') {
            patchEntry(assistantId, (entry) => ({
              ...entry,
              toolCalls: [
                ...(entry.toolCalls ?? []),
                { id: event.id ?? nextId(), name: event.name, input: event.input ?? {} },
              ],
              plan: entry.plan
                ? { ...entry.plan, done: Math.min(entry.plan.steps.length, entry.plan.done + 1) }
                : entry.plan,
            }));
          } else if (event.type === 'plan') {
            patchEntry(assistantId, (entry) => ({ ...entry, plan: { steps: event.steps, done: 0 } }));
          } else if (event.type === 'compacted') {
            patchEntry(assistantId, (entry) => ({ ...entry, compacted: event.omitted }));
          } else if (event.type === 'question') {
            patchEntry(assistantId, (entry) => ({ ...entry, question: event.question }));
          } else if (event.type === 'edit') {
            patchEntry(assistantId, (entry) => ({
              ...entry,
              proposal: { ...event.proposal, status: 'pending' } as AiProposal,
              status: 'pending',
            }));
          } else if (event.type === 'done' && event.stopReason === 'cancelled') {
            patchEntry(assistantId, (entry) => ({ ...entry, stopped: true }));
          } else if (event.type === 'error') {
            patchEntry(assistantId, (entry) => ({ ...entry, content: `${entry.content}\n\n⚠ ${event.message}` }));
          }
        },
        controller.signal,
      );
      setConfigured(true);
    } catch (error) {
      if (!controller.signal.aborted) {
        patchEntry(assistantId, (entry) => ({ ...entry, content: `${entry.content}\n\n⚠ ${(error as Error).message}` }));
      }
    } finally {
      setPending((current) =>
        Object.fromEntries(Object.entries(current).filter(([key]) => key !== assistantId)),
      );
      setDraft('');
      setMentions([]);
      setMentionQuery(null);
    }
  };

  const stop = (id?: string): void => {
    if (id) {
      pending[id]?.abort();
      patchEntry(id, (entry) => ({ ...entry, stopped: true }));
      return;
    }
    for (const controller of Object.values(pending)) controller.abort();
    setEntries((current) => current.map((entry) => (pending[entry.id] ? { ...entry, stopped: true } : entry)));
  };

  const answerQuestion = (entry: Entry, values: string[]) => {
    if (!entry.question) return;
    patchEntry(entry.id, (item) => ({ ...item, question: undefined }));
    void send(`You chose: ${values.join(', ')}`, { questionId: entry.question?.id ?? '', values });
  };

  const applyProposal = async (entry: Entry) => {
    if (!entry.proposal || entry.status !== 'pending') return;
    try {
      const result = await aiApi.apply(entry.proposal.payload);
      patchEntry(entry.id, (item) => ({ ...item, status: 'applied', undoToken: result.undoToken }));
      pushToast({
        title: result.status === 'inbox' ? 'Saved to Inbox' : 'Change applied',
        message: entry.proposal?.title,
        tone: 'success',
      });
    } catch (error) {
      pushToast({ title: 'Could not apply', message: (error as Error).message, tone: 'error' });
    }
  };

  const revertProposal = async (entry: Entry) => {
    if (!entry.undoToken) return;
    try {
      await aiApi.revert(entry.undoToken);
      patchEntry(entry.id, (item) => ({ ...item, status: 'discarded', undoToken: null }));
      pushToast({ title: 'Change reverted', tone: 'success' });
    } catch (error) {
      pushToast({ title: 'Could not revert', message: (error as Error).message, tone: 'error' });
    }
  };

  const newChat = () => {
    for (const controller of Object.values(pending)) controller.abort();
    setPending({});
    setEntries([]);
    setSessionId(nextId());
    localStorage.removeItem(ACTIVE_KEY);
    void aiApi.clear();
    pushToast({ title: 'New chat ready', tone: 'info' });
  };

  const openSession = (session: Session) => {
    for (const controller of Object.values(pending)) controller.abort();
    setPending({});
    setSessionId(session.id);
    setEntries(session.entries);
    localStorage.setItem(ACTIVE_KEY, session.id);
    setShowHistory(false);
  };

  const deleteSession = (id: string) => {
    const updated = sessions.filter((session) => session.id !== id);
    setSessions(updated);
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(updated));
    if (id === sessionId) {
      setEntries([]);
      setSessionId('');
      localStorage.removeItem(ACTIVE_KEY);
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            key="scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.1 : 0.2 }}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] lg:bg-black/20"
            aria-hidden="true"
          />
          <motion.aside
            key="panel"
            role="dialog"
            aria-label="AI assistant"
            variants={reduced ? undefined : panelSlide}
            initial={reduced ? { opacity: 0 } : 'hidden'}
            animate={reduced ? { opacity: 1 } : 'visible'}
            exit={reduced ? { opacity: 0 } : 'exit'}
            className={`fixed inset-y-0 right-0 z-50 flex flex-col bg-surface shadow-[0_0_80px_rgba(0,0,0,0.6)] transition-[width] duration-200 ${
              fullscreen ? 'w-full' : 'w-full border-l border-border sm:w-[min(480px,100vw)]'
            }`}
          >
            <div className="relative flex items-center gap-2 border-b border-border px-4 py-3">
              <div className="pointer-events-none absolute inset-0 ascii-band opacity-40" aria-hidden="true" />
              <span className={`relative z-10 grid h-9 w-9 place-items-center rounded-control ${configured ? 'bg-accent/15 text-accent' : 'bg-raised text-muted'}`}>
                <Sparkles size={17} className={configured && !reduced ? 'iam-bob' : ''} />
              </span>
              <div className="relative z-10 min-w-0 flex-1">
                <h2 className="font-mono text-[14px] font-semibold text-text">Assistant</h2>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.p
                    key={`${configured}-${contextLabel}-${busy}`}
                    variants={contextChip}
                    initial={reduced ? false : 'hidden'}
                    animate="visible"
                    exit="exit"
                    className="mono-label truncate"
                  >
                    {configured === false
                      ? 'not configured'
                      : busy
                        ? `working · ${Object.keys(pending).length}`
                        : `${contextLabel} · ${configured ? 'ready' : 'checking…'}`}
                  </motion.p>
                </AnimatePresence>
              </div>
              <div className="relative z-10 flex items-center gap-0.5">
                <Button
                  size="sm"
                  variant="ghost"
                  iconOnly
                  aria-label={fullscreen ? 'Exit full screen' : 'Enter full screen'}
                  onClick={() => setFullscreen((value) => !value)}
                >
                  {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </Button>
                <Button size="sm" variant="ghost" iconOnly aria-label="Chat history" onClick={() => setShowHistory((value) => !value)}>
                  <History size={16} />
                </Button>
                <Button size="sm" variant="ghost" iconOnly aria-label="AI settings" onClick={() => { setOpen(false); navigate('/settings'); }}>
                  <Settings2 size={16} />
                </Button>
                <Button size="sm" variant="ghost" iconOnly aria-label="New chat" onClick={newChat}>
                  <MessageSquarePlus size={16} />
                </Button>
                <Button size="sm" variant="ghost" iconOnly aria-label="Close assistant" onClick={() => setOpen(false)}>
                  <X size={16} />
                </Button>
              </div>
            </div>

            <AnimatePresence>
              {showHistory ? (
                <motion.div
                  initial={reduced ? false : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={reduced ? { duration: 0.1 } : { duration: 0.2 }}
                  className="overflow-hidden border-b border-border bg-bg/60"
                >
                  <div className="max-h-52 overflow-y-auto p-2">
                    <p className="mono-label mb-1 px-1">Saved chats</p>
                    {sessions.length === 0 ? <p className="px-1 text-[12px] text-muted">No saved chats yet.</p> : null}
                    {sessions.map((session) => (
                      <div key={session.id} className="flex items-center gap-1 rounded-control px-1 hover:bg-raised">
                        <button
                          type="button"
                          onClick={() => openSession(session)}
                          className="min-w-0 flex-1 py-2 text-left"
                        >
                          <span className="block truncate font-mono text-[12px] text-text">{session.title}</span>
                          <span className="mono-label">{new Date(session.updatedAt).toLocaleString()}</span>
                        </button>
                        <Button size="sm" variant="ghost" iconOnly aria-label={`Delete chat ${session.title}`} onClick={() => deleteSession(session.id)}>
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    ))}
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>

            {busy && !reduced ? (
              <div className="relative h-0.5 overflow-hidden bg-border/40" role="progressbar" aria-label="Assistant working">
                <div className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-accent to-transparent iam-ai-scan" />
              </div>
            ) : null}

            {configured === false ? (
              <div className="m-3 rounded-card border border-warning/40 bg-warning/5 p-3 text-[13px] text-text">
                Connect your own AI endpoint first. Nothing is sent anywhere until you do.
                <Button size="sm" variant="secondary" className="mt-2" onClick={() => { setOpen(false); navigate('/settings'); }}>Open AI settings</Button>
              </div>
            ) : null}

            <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
              {entries.length === 0 ? (
                <div className="flex h-full flex-col justify-center gap-3">
                  <div className="rounded-card border border-border bg-bg p-4">
                    <p className="font-mono text-[13px] font-semibold text-text">Give your agent taste.</p>
                    <p className="mt-2 text-[13px] leading-5 text-muted">I read your folders, taste notes and reference frames before I suggest anything. Ask me anything, or start with one of these. Several questions can run at once.</p>
                  </div>
                  <motion.div
                    className="grid gap-2"
                    variants={reduced ? undefined : quickStagger}
                    initial={reduced ? false : 'hidden'}
                    animate="visible"
                  >
                    {QUICK.map((item, index) => (
                      <motion.button
                        key={item.label}
                        type="button"
                        variants={reduced ? undefined : aiMessage}
                        onClick={() => void send(item.prompt)}
                        className="group rounded-control border border-border bg-bg px-3 py-2 text-left text-[13px] text-text transition-colors hover:border-accent/60 hover:bg-accent/5"
                      >
                        <span className="mr-2 font-mono text-[10px] text-accent">{String(index + 1).padStart(2, '0')}</span>
                        {item.label}
                      </motion.button>
                    ))}
                  </motion.div>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {entries.map((entry) => (
                    <motion.div
                      key={entry.id}
                      variants={reduced ? undefined : aiMessage}
                      initial={reduced ? { opacity: 0 } : 'hidden'}
                      animate={reduced ? { opacity: 1 } : 'visible'}
                      exit={reduced ? { opacity: 0 } : 'exit'}
                      className={`mb-3 ${entry.role === 'user' ? 'flex justify-end' : ''}`}
                    >
                      <div className={`relative isolate max-w-[92%] rounded-card border px-3 py-2 ${
                        entry.role === 'user' ? 'border-accent/40 bg-accent/10' : 'border-border bg-bg'
                      }`}>
                        {pending[entry.id] && !reduced ? (
                          <span className="pointer-events-none absolute -inset-px -z-10 rounded-card bg-accent/10 iam-ai-halo" aria-hidden="true" />
                        ) : null}
                        {entry.role === 'user' ? (
                          <p className="whitespace-pre-wrap text-[13px] leading-5 text-text">{entry.content}</p>
                        ) : (
                          <>
                            {entry.toolCalls?.length ? (
                              <motion.div className="mb-2 flex flex-wrap gap-1" layout>
                                <AnimatePresence initial={false}>
                                  {entry.toolCalls.map((call) => (
                                    <motion.span
                                      key={call.id}
                                      variants={reduced ? undefined : toolChip}
                                      initial={reduced ? false : 'hidden'}
                                      animate="visible"
                                      exit="exit"
                                      className="rounded-chip border border-accent/30 bg-accent/5 px-1.5 py-0.5 font-mono text-[10px] text-accent"
                                    >
                                      {call.name}
                                    </motion.span>
                                  ))}
                                </AnimatePresence>
                              </motion.div>
                            ) : null}
                            {entry.plan ? <PlanCard steps={entry.plan.steps} done={entry.plan.done} /> : null}
                            {entry.compacted ? (
                              <p className="mono-label mb-2 text-warning">auto-compacted · {entry.compacted} older messages omitted</p>
                            ) : null}
                            {entry.thinking ? (
                              <details className="mb-2 rounded-control border border-border bg-bg/60 px-2 py-1">
                                <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-wider text-muted">thinking · {entry.thinking.length} chars</summary>
                                <p className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap text-[12px] leading-4 text-muted">{entry.thinking.slice(0, 1500)}</p>
                              </details>
                            ) : null}
                            {entry.content ? <Markdown source={entry.content} /> : null}
                            {pending[entry.id] && entry.content ? (
                              <span className={`ml-0.5 inline-block h-3.5 w-[2px] bg-accent ${reduced ? '' : 'iam-caret'}`} aria-hidden="true" />
                            ) : null}
                            {pending[entry.id] ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="mt-2 normal-case tracking-normal"
                                onClick={() => stop(entry.id)}
                              >
                                <Square size={11} /> Stop this answer
                              </Button>
                            ) : null}
                            {entry.stopped ? (
                              <p className="mono-label mt-2 text-warning">Stopped</p>
                            ) : null}
                            {entry.question ? (
                              <McqCard question={entry.question} busy={Boolean(pending[entry.id])} onAnswer={(values) => answerQuestion(entry, values)} />
                            ) : null}
                            {entry.proposal ? (
                              <EditProposalCard
                                proposal={entry.proposal}
                                busy={false}
                                status={entry.status ?? 'pending'}
                                undoToken={entry.undoToken}
                                onApply={() => void applyProposal(entry)}
                                onRevert={() => void revertProposal(entry)}
                                onDiscard={() => patchEntry(entry.id, (item) => ({ ...item, status: 'discarded' }))}
                              />
                            ) : null}
                          </>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}
            </div>

            <div className="border-t border-border p-3">
              <div className="relative flex items-end gap-2 rounded-card border border-border bg-bg p-2 focus-within:border-accent">
                {mentionQuery !== null ? (
                  <div className="absolute bottom-full left-0 right-0 z-20 mb-2 max-h-56 overflow-y-auto rounded-card border border-border bg-raised p-1 shadow-2xl">
                    <p className="mono-label px-2 py-1">Reference a video · @mention</p>
                    {mentionItems
                      .filter((item) => item.title.toLowerCase().includes(mentionQuery.toLowerCase()))
                      .slice(0, 6)
                      .map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            const at = draft.lastIndexOf('@');
                            setDraft(`${draft.slice(0, at)}@${item.title} `);
                            setMentions((current) =>
                              current.some((m) => m.id === item.id)
                                ? current
                                : [...current, { id: item.id, title: item.title }],
                            );
                            setMentionQuery(null);
                          }}
                          className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-[12px] text-text hover:bg-accent/10"
                        >
                          <span className="truncate">{item.title}</span>
                          <span className="mono-label ml-auto">{item.type}</span>
                        </button>
                      ))}
                    {mentions.length ? (
                      <p className="mono-label px-2 py-1 text-accent">{mentions.length} attached</p>
                    ) : null}
                  </div>
                ) : null}
                <textarea
                  value={draft}
                  rows={2}
                  aria-label="Message your AI assistant"
                  placeholder={configured === false ? 'Connect an endpoint in Settings…' : 'Ask anything — several questions can run at once…'}
                  onChange={(event) => {
                    const value = event.target.value;
                    setDraft(value);
                    const at = value.lastIndexOf('@');
                    setMentionQuery(at >= 0 ? value.slice(at + 1) : null);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void send(draft);
                    }
                  }}
                  className={`max-h-32 min-h-[44px] flex-1 resize-none bg-transparent text-[13px] leading-5 text-text placeholder:text-muted ${focusRing}`}
                />
                <div className="relative">
                  {busy ? (
                    <span className="pointer-events-none absolute -inset-1 rounded-full border-2 border-accent/25 border-t-accent iam-spin" aria-hidden="true" />
                  ) : null}
                  <Button
                    size="sm"
                    variant="primary"
                    iconOnly
                    aria-label="Send message"
                    disabled={!draft.trim()}
                    className="relative z-10"
                    onClick={() => void send(draft)}
                  >
                    {busy ? <LoaderCircle size={16} className="iam-spin" /> : <ArrowUp size={16} />}
                  </Button>
                </div>
                {busy ? (
                  <Button size="sm" variant="ghost" iconOnly aria-label="Stop all answers" title="Stop all" onClick={() => stop()}>
                    <Square size={14} />
                  </Button>
                ) : null}
              </div>
              <div className="mt-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-muted">
                <span>{contextLabel}</span>
                <button type="button" onClick={newChat} className="flex items-center gap-1 hover:text-danger">
                  <Trash2 size={11} /> New chat
                </button>
              </div>
            </div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
}
