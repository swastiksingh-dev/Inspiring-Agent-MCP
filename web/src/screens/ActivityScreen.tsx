import { motion } from 'framer-motion';
import { Activity as ActivityIcon, Pause, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { setEventsPaused, subscribeActivity, type ActivityEvent } from '../api/events.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import { activitySlide } from '../motion/variants.js';
import { Button } from '../components/ui/Button.js';
import { EmptyState } from '../components/ui/EmptyState.js';
import { focusRing } from '../components/ui/Input.js';

function describe(event: ActivityEvent): { actor: string; action: string; target: string } {
  const payload = event.payload;
  const name = typeof payload.agentName === 'string' ? payload.agentName : 'Agent';
  const item = typeof payload.id === 'string' ? payload.id.slice(0, 8) : '';
  switch (event.type) {
    case 'inbox.received':
      return { actor: name, action: 'saved to Inbox', target: item };
    case 'usage.logged':
      return { actor: name, action: 'used a reference', target: item };
    case 'analysis.completed':
      return { actor: 'Analyzer', action: 'finished analysing', target: item };
    case 'analysis.failed':
      return { actor: 'Analyzer', action: 'could not analyse', target: item };
    case 'item.created':
      return { actor: 'Library', action: 'received', target: item };
    case 'item.updated':
      return { actor: 'Library', action: 'updated', target: item };
    case 'folder.changed':
      return { actor: 'Library', action: 'changed folder', target: item };
    case 'taste.updated':
      return { actor: 'Library', action: 'updated taste', target: item };
    case 'moodboard.changed':
      return { actor: 'Library', action: 'changed a moodboard', target: item };
    case 'link.progress':
      return { actor: 'Downloader', action: 'is fetching a link', target: String(payload.url ?? '').slice(0, 40) };
    case 'link.completed':
      return { actor: 'Downloader', action: 'saved a link', target: String(payload.url ?? '').slice(0, 40) };
    case 'link.failed':
      return { actor: 'Downloader', action: 'could not fetch a link', target: String(payload.url ?? '').slice(0, 40) };
    default:
      return { actor: 'System', action: event.type.replace('.', ' '), target: item };
  }
}

function ago(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export function ActivityScreen() {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [paused, setPaused] = useState(false);
  const [filter, setFilter] = useState('');
  const reduced = useMotionPreference();

  useEffect(() => {
    const unsubscribe = subscribeActivity((event) => setEvents((current) => [event, ...current].slice(0, 80)));
    return unsubscribe;
  }, []);

  const togglePause = () => {
    setPaused((value) => {
      setEventsPaused(!value);
      return !value;
    });
  };

  const visible = filter
    ? events.filter((event) => `${event.type} ${describe(event).actor}`.toLowerCase().includes(filter.toLowerCase()))
    : events;

  return (
    <div className="mx-auto max-w-[1000px] px-4 pb-24 pt-6 md:px-6 lg:pb-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mono-label mb-2 text-accent">Live</p>
          <h1 tabIndex={-1} className="font-mono text-2xl font-bold text-text outline-none">Activity</h1>
          <p className="mt-1 text-[13px] text-muted">What your agents and your library have been doing.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Filter events…"
            aria-label="Filter activity"
            className={`h-9 w-44 rounded-control border border-border bg-surface px-3 text-[13px] text-text ${focusRing}`}
          />
          <Button size="sm" variant="secondary" onClick={togglePause}>
            {paused ? <Play size={14} /> : <Pause size={14} />}
            {paused ? 'Resume' : 'Pause'}
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="Nothing yet"
          message="Connect an agent and ask it to read your taste profile — activity will appear here."
          action={<Button variant="secondary" onClick={() => window.location.assign('/settings')}>Open connect guide</Button>}
        />
      ) : (
        <ul aria-live="polite" aria-label="Activity events" className="space-y-2">
          {visible.map((event) => {
            const { actor, action, target } = describe(event);
            return (
              <motion.li
                key={event.id}
                variants={activitySlide}
                initial={reduced ? false : 'hidden'}
                animate="visible"
                className="flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-control bg-accent/10 text-accent">
                  <ActivityIcon size={15} />
                </span>
                <span className="font-mono text-[13px] text-text">{actor}</span>
                <span className="text-[13px] text-muted">{action}</span>
                <code className="truncate font-mono text-[12px] text-accent-2">{target}</code>
                <span className="ml-auto shrink-0 font-mono text-[11px] text-muted">{ago(event.at)}</span>
              </motion.li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
