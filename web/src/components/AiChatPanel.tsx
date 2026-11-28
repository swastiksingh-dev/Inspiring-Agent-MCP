import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, MessageSquarePlus, Settings2, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { aiApi, streamAiChat, type AiEvent, type AiProposal, type AiQuestion } from '../api/ai.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import { useUiStore } from '../store.js';
import { Markdown } from './Markdown.js';
import { EditProposalCard } from './ai/EditProposalCard.js';
import { McqCard } from './ai/McqCard.js';
import { Button } from './ui/Button.js';

interface Entry {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: Array<{ id: string; name: string; input: Record<string, unknown> }>;
  toolCallId?: string;
  toolName?: string;
  question?: AiQuestion;
  proposal?: AiProposal;
  status?: 'pending' | 'applied' | 'discarded';
}

const HISTORY_KEY = 'iam-ai-chat';
const QUICK = [
  { label: 'Interview me about this folder', prompt: 'Interview me about this folder with a few multiple-choice questions, then draft its taste.md.' },
  { label: 'Interview me about this video', prompt: 'Look at the selected video and ask me what I like about it, then draft taste notes and comments.' },
  { label: 'Summarise my references', prompt: 'Summarise the references in my current context and tell me what my taste seems to be.' },
  { label: 'Diagnose a failed analysis', prompt: 'Check my system status and tell me how to fix any failed analysis jobs.' },
];

function nextId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function AiChatPanel() {
  const open = useUiStore((state) => state.aiPanelOpen);
  const setOpen = useUiStore((state) => state.setAiPanelOpen);
  const pushToast = useUiStore((state) => state.pushToast);
  const reduced = useMotionPreference();
  const location = useLocation();
  const navigate = useNavigate();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [contextLabel, setContextLabel] = useState('Whole library');
  const scrollRef = useRef<HTMLDivElement>(null);

  const match = /^\/(item|folder)\/([^/]+)/.exec(location.pathname);
  const context = match?.[1] === 'item' ? { itemId: match[2] } : match?.[1] === 'folder' ? { folderId: match[2] } : undefined;

  useEffect(() => {
    void aiApi.settings().then((settings) => setConfigured(settings.configured)).catch(() => setConfigured(false));
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) setEntries(JSON.parse(raw) as Entry[]);
    } catch {
      // A corrupt history never blocks the panel.
    }
  }, []);

  useEffect(() => {
    setContextLabel(context?.itemId ? 'Selected reference' : context?.folderId ? 'Current folder' : 'Whole library');
  }, [context?.itemId, context?.folderId]);

  useEffect(() => {
    if (entries.length) localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(-40)));
  }, [entries]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
  }, [entries, reduced]);

  const patchAssistant = (id: string, change: (entry: Entry) => Entry) =>
    setEntries((current) => current.map((entry) => (entry.id === id ? change(entry) : entry)));

  const send = async (text: string, answer?: { questionId: string; values: string[] }): Promise<void> => {
    if (busy || !text.trim()) return;
    setBusy(true);
    const assistantId = nextId();
    setEntries((current) => [
      ...current.slice(-39),
      { id: nextId(), role: 'user', content: text.trim() },
      { id: assistantId, role: 'assistant', content: '' },
    ]);
    const history = entries.slice(-39).map((entry) => ({
      role: entry.role,
      content: entry.content,
      ...(entry.toolCalls ? { toolCalls: entry.toolCalls } : {}),
      ...(entry.toolCallId ? { toolCallId: entry.toolCallId, toolName: entry.toolName } : {}),
    }));
    try {
      await streamAiChat({ messages: history, context, ...(answer ? { answer } : {}) }, (event: AiEvent) => {
        if (event.type === 'token') {
          patchAssistant(assistantId, (entry) => ({ ...entry, content: entry.content + event.text }));
        } else if (event.type === 'tool_done') {
          patchAssistant(assistantId, (entry) => ({
            ...entry,
            toolCalls: [
              ...(entry.toolCalls ?? []),
              { id: event.id ?? nextId(), name: event.name, input: event.input ?? {} },
            ],
          }));
        } else if (event.type === 'question') {
          patchAssistant(assistantId, (entry) => ({ ...entry, question: event.question }));
        } else if (event.type === 'edit') {
          patchAssistant(assistantId, (entry) => ({ ...entry, proposal: { ...event.proposal, status: 'pending' } as AiProposal, status: 'pending' }));
        } else if (event.type === 'error') {
          patchAssistant(assistantId, (entry) => ({ ...entry, content: `${entry.content}\n\n⚠ ${event.message}` }));
        }
      });
      setConfigured(true);
    } catch (error) {
      patchAssistant(assistantId, (entry) => ({ ...entry, content: `${entry.content}\n\n⚠ ${(error as Error).message}` }));
    } finally {
      setBusy(false);
      setDraft('');
    }
  };

  const answerQuestion = (entry: Entry, values: string[]) => {
    if (!entry.question) return;
    setEntries((current) =>
      current.map((item) => (item.id === entry.id ? { ...item, question: undefined } : item)),
    );
    void send(`You chose: ${values.join(', ')}`, { questionId: entry.question.id, values });
  };

  const applyProposal = async (entry: Entry) => {
    if (!entry.proposal || entry.status !== 'pending') return;
    setBusy(true);
    try {
      const result = await aiApi.apply(entry.proposal.payload);
      patchAssistant(entry.id, (item) => ({ ...item, status: 'applied' }));
      pushToast({
        title: result.status === 'inbox' ? 'Saved to Inbox' : 'Change applied',
        message: entry.proposal?.title,
        tone: 'success',
      });
      void aiApi.clear();
    } catch (error) {
      pushToast({ title: 'Could not apply', message: (error as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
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
            initial={reduced ? { opacity: 0 } : { x: '100%' }}
            animate={reduced ? { opacity: 1 } : { x: 0 }}
            exit={reduced ? { opacity: 0 } : { x: '100%' }}
            transition={reduced ? { duration: 0.12 } : { type: 'spring', stiffness: 280, damping: 30 }}
            className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border bg-surface shadow-[0_0_80px_rgba(0,0,0,0.6)] sm:w-[min(480px,100vw)]"
          >
            <div className="relative flex items-center gap-3 border-b border-border px-4 py-3">
              <div className="absolute inset-0 ascii-band opacity-40" aria-hidden="true" />
              <span className={`relative grid h-9 w-9 place-items-center rounded-control ${configured ? 'bg-accent/15 text-accent' : 'bg-raised text-muted'}`}>
                <Sparkles size={17} className={configured && !reduced ? 'iam-bob' : ''} />
              </span>
              <div className="relative min-w-0 flex-1">
                <h2 className="font-mono text-[14px] font-semibold text-text">Assistant</h2>
                <p className="mono-label truncate">{configured === false ? 'not configured' : `${contextLabel} · ${configured ? 'ready' : 'checking…'}`}</p>
              </div>
              <Button size="sm" variant="ghost" iconOnly aria-label="AI settings" onClick={() => { setOpen(false); navigate('/settings'); }}>
                <Settings2 size={16} />
              </Button>
              <Button size="sm" variant="ghost" iconOnly aria-label="New chat" onClick={() => { setEntries([]); localStorage.removeItem(HISTORY_KEY); void aiApi.clear(); }}>
                <MessageSquarePlus size={16} />
              </Button>
              <Button size="sm" variant="ghost" iconOnly aria-label="Close assistant" onClick={() => setOpen(false)}>
                <X size={16} />
              </Button>
            </div>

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
                    <p className="mt-2 text-[13px] leading-5 text-muted">I read your folders, taste notes and reference frames before I suggest anything. Ask me anything, or start with one of these.</p>
                  </div>
                  <div className="grid gap-2">
                    {QUICK.map((item, index) => (
                      <motion.button
                        key={item.label}
                        type="button"
                        initial={reduced ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={reduced ? { duration: 0.1 } : { delay: index * 0.04 }}
                        onClick={() => void send(item.prompt)}
                        className="rounded-control border border-border bg-bg px-3 py-2 text-left text-[13px] text-text hover:border-accent/50"
                      >
                        {item.label}
                      </motion.button>
                    ))}
                  </div>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {entries.map((entry) => (
                    <motion.div
                      key={entry.id}
                      initial={reduced ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={reduced ? { duration: 0.1 } : { type: 'spring', stiffness: 300, damping: 28 }}
                      className={`mb-3 ${entry.role === 'user' ? 'flex justify-end' : ''}`}
                    >
                      <div className={`max-w-[92%] rounded-card border px-3 py-2 ${
                        entry.role === 'user' ? 'border-accent/40 bg-accent/10' : 'border-border bg-bg'
                      }`}>
                        {entry.role === 'user' ? (
                          <p className="whitespace-pre-wrap text-[13px] leading-5 text-text">{entry.content}</p>
                        ) : (
                          <>
                            {entry.toolCalls?.length ? (
                              <div className="mb-2 flex flex-wrap gap-1">
                                {entry.toolCalls.map((call) => (
                                  <span key={call.id} className="rounded-chip border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted">{call.name}</span>
                                ))}
                              </div>
                            ) : null}
                            {entry.content ? <Markdown source={entry.content} /> : null}
                            {busy && entry === entries[entries.length - 1] && !entry.content ? (
                              <span className="inline-flex gap-1" aria-label="Thinking">
                                <span className="h-2 w-2 rounded-full bg-accent iam-pulse-dot" />
                                <span className="h-2 w-2 rounded-full bg-accent iam-pulse-dot [animation-delay:180ms]" />
                                <span className="h-2 w-2 rounded-full bg-accent iam-pulse-dot [animation-delay:360ms]" />
                              </span>
                            ) : null}
                            {entry.question ? (
                              <McqCard question={entry.question} busy={busy} onAnswer={(values) => answerQuestion(entry, values)} />
                            ) : null}
                            {entry.proposal ? (
                              <EditProposalCard
                                proposal={entry.proposal}
                                busy={busy}
                                status={entry.status ?? 'pending'}
                                onApply={() => void applyProposal(entry)}
                                onDiscard={() => patchAssistant(entry.id, (item) => ({ ...item, status: 'discarded' }))}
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
              <div className="flex items-end gap-2 rounded-card border border-border bg-bg p-2 focus-within:border-accent">
                <textarea
                  value={draft}
                  rows={2}
                  aria-label="Message your AI assistant"
                  placeholder={configured === false ? 'Connect an endpoint in Settings…' : 'Ask about your references…'}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      void send(draft);
                    }
                  }}
                  className="max-h-32 min-h-[44px] flex-1 resize-none bg-transparent text-[13px] leading-5 text-text placeholder:text-muted focus:outline-none"
                />
                <Button size="sm" variant="primary" iconOnly aria-label="Send message" loading={busy} disabled={!draft.trim()} onClick={() => void send(draft)}>
                  <ArrowUp size={16} />
                </Button>
              </div>
              <div className="mt-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-muted">
                <span>{contextLabel}</span>
                <button type="button" onClick={() => { setEntries([]); localStorage.removeItem(HISTORY_KEY); }} className="flex items-center gap-1 hover:text-danger">
                  <Trash2 size={11} /> Clear
                </button>
              </div>
            </div>
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>
  );
}
