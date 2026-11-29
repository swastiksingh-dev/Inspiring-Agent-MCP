import { Check, KeyRound, ListFilter, Sparkles, Wifi } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { aiApi, type AiSettings } from '../../api/ai.js';
import { Button } from '../ui/Button.js';
import { Field, focusRing, Input } from '../ui/Input.js';
import { useUiStore } from '../../store.js';

/** Connection form. The key is write-only: it is never read back from the server. */
export function AiSettingsSection() {
  const pushToast = useUiStore((state) => state.pushToast);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [protocol, setProtocol] = useState<'openai' | 'anthropic'>('openai');
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [supportsImages, setSupportsImages] = useState(false);
  const [allowPrivate, setAllowPrivate] = useState(false);
  const [timeoutMs, setTimeoutMs] = useState(180_000);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [models, setModels] = useState<Array<{ id: string; label: string }>>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [autoCompact, setAutoCompact] = useState(true);
  const [maxContextMessages, setMaxContextMessages] = useState(12);
  const [agentSteps, setAgentSteps] = useState(8);
  // A slow settings fetch must never overwrite what the user just typed.
  const dirty = useRef(false);
  const touch = (): void => {
    dirty.current = true;
  };

  const loadModels = async (): Promise<void> => {
    setLoadingModels(true);
    try {
      const result = await aiApi.models();
      setModels(result.models);
      setProtocol(result.protocol);
      setModel((current) => current || result.models[0]?.id || '');
    } catch (error) {
      pushToast({ title: 'Model list unavailable', message: (error as Error).message, tone: 'error' });
    } finally {
      setLoadingModels(false);
    }
  };

  useEffect(() => {
    void aiApi.settings().then((value) => {
      setSettings(value);
      if (!dirty.current) {
        setProtocol(value.protocol);
        setBaseUrl(value.baseUrl);
        setModel(value.model);
        setSupportsImages(value.supportsImages);
        setAllowPrivate(value.allowPrivate);
        setTimeoutMs(value.timeoutMs);
        setAutoCompact(value.autoCompact);
        setMaxContextMessages(value.maxContextMessages);
        setAgentSteps(value.agentSteps);
      }
      if (value.configured) void loadModels();
    }).catch(() => undefined);
  }, []);

  const save = async (): Promise<boolean> => {
    setSaving(true);
    try {
      const next = await aiApi.saveSettings({
        protocol,
        baseUrl,
        model,
        supportsImages,
        allowPrivate,
        timeoutMs,
        autoCompact,
        maxContextMessages,
        agentSteps,
        ...(apiKey ? { apiKey } : {}),
      });
      setSettings(next);
      setApiKey('');
      pushToast({ title: 'AI connection saved', message: 'Your key is encrypted on this machine.', tone: 'success' });
      return true;
    } catch (error) {
      pushToast({ title: 'Could not save connection', message: (error as Error).message, tone: 'error' });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const test = async (): Promise<void> => {
    if (!(await save())) return;
    setTesting(true);
    try {
      const result = await aiApi.test();
      pushToast({ title: 'Connection works', message: `Model ${result.model} answered.`, tone: 'success' });
    } catch (error) {
      pushToast({ title: 'Connection failed', message: (error as Error).message, tone: 'error' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="mb-5 rounded-card border border-border bg-surface p-5" onInput={touch} onChange={touch}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="mono-label mb-1 flex items-center gap-2"><Sparkles size={14} /> AI connection</h2>
          <p className="text-[13px] text-muted">
            {settings?.configured ? `Connected to ${settings.model || 'your model'} · key ${settings.keyMasked ?? ''}` : 'Not configured — nothing is sent until you ask the assistant.'}
          </p>
        </div>
        <span className={`rounded-chip border px-2 py-1 font-mono text-[11px] uppercase ${settings?.configured ? 'border-success/40 bg-success/10 text-success' : 'border-border text-muted'}`}>
          {settings?.configured ? <><Check size={11} className="mr-1 inline" /> ready</> : 'off'}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="API format">
          <select
            value={protocol}
            onChange={(event) => setProtocol(event.target.value as 'openai' | 'anthropic')}
            aria-label="API format"
            className={`h-10 w-full rounded-control border border-border bg-bg px-3 text-[13px] text-text ${focusRing}`}
          >
            <option value="openai">OpenAI-compatible</option>
            <option value="anthropic">Anthropic Messages</option>
          </select>
        </Field>
        <Field label="Model" hint="Fetch the list, or type a model name.">
          <div className="flex gap-2">
            <Input
              list="ai-model-options"
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder="gpt-4o-mini / claude-… / llama3"
              aria-label="AI model"
            />
            <datalist id="ai-model-options">
              {models.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
            </datalist>
            <Button
              size="sm"
              variant="secondary"
              iconOnly
              aria-label="Fetch available models"
              title="Fetch available models"
              loading={loadingModels}
              onClick={() => void loadModels()}
            >
              <ListFilter size={14} />
            </Button>
          </div>
        </Field>
      </div>

      <div className="mt-4">
        <Field label="Endpoint base URL" hint="e.g. https://api.openai.com/v1 or http://127.0.0.1:8080/v1">
          <Input
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            onBlur={() => {
              if (/anthropic/i.test(baseUrl)) setProtocol('anthropic');
              else if (/openai/i.test(baseUrl)) setProtocol('openai');
            }}
            placeholder="https://api.example.com/v1"
            aria-label="AI endpoint"
            className="font-mono text-[12px]"
          />
        </Field>
      </div>

      <div className="mt-4">
        <Field label="API key" hint={settings?.keyMasked ? `Saved: ${settings.keyMasked} — leave blank to keep it.` : 'Encrypted with your Windows account. Never shown again.'}>
          <Input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="sk-…" aria-label="AI API key" autoComplete="off" className="font-mono text-[12px]" />
        </Field>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 text-[13px] text-text">
          <input type="checkbox" checked={supportsImages} onChange={(event) => setSupportsImages(event.target.checked)} className={`h-4 w-4 accent-[var(--color-accent)] ${focusRing}`} />
          This model can see images
        </label>
        <label className="flex items-center gap-2 text-[13px] text-text">
          <input type="checkbox" checked={allowPrivate} onChange={(event) => setAllowPrivate(event.target.checked)} className={`h-4 w-4 accent-[var(--color-accent)] ${focusRing}`} />
          Allow a private/local endpoint
        </label>
        <Field label="Timeout (ms)">
          <Input type="number" min={5000} max={300000} step={5000} value={timeoutMs} onChange={(event) => setTimeoutMs(Number(event.target.value))} aria-label="AI timeout" className="w-28 font-mono text-[12px]" />
        </Field>
        <Field label="Context messages" hint="Auto-compact keeps this many recent turns.">
          <Input type="number" min={4} max={60} value={maxContextMessages} onChange={(event) => setMaxContextMessages(Number(event.target.value))} aria-label="Context messages" className="w-24 font-mono text-[12px]" />
        </Field>
        <Field label="Agent steps" hint="Max tool rounds per answer.">
          <Input type="number" min={1} max={12} value={agentSteps} onChange={(event) => setAgentSteps(Number(event.target.value))} aria-label="Agent steps" className="w-24 font-mono text-[12px]" />
        </Field>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 text-[13px] text-text">
          <input type="checkbox" checked={autoCompact} onChange={(event) => setAutoCompact(event.target.checked)} className={`h-4 w-4 accent-[var(--color-accent)] ${focusRing}`} />
          Auto-compact long chats
        </label>
        <span className="font-mono text-[11px] text-muted">Shortcut: Ctrl/Cmd + Shift + A opens the assistant</span>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <Button size="sm" variant="primary" loading={saving} onClick={() => void save()}><KeyRound size={14} /> Save connection</Button>
        <Button size="sm" variant="secondary" loading={testing} onClick={() => void test()}><Wifi size={14} /> Test connection</Button>
      </div>
      <p className="mt-3 text-[12px] leading-5 text-muted">
        Messages and any attached frames are sent only to this endpoint when you send a chat message. No call is made when the app opens.
      </p>
    </section>
  );
}
