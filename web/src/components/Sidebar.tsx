import {
  Activity,
  FolderHeart,
  Inbox,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useInbox } from '../api/hooks.js';
import { assets } from '../assets.js';
import { Mascot } from '../motion/Mascot.js';
import { useUiStore } from '../store.js';
import { FolderTree } from './FolderTree.js';
import { Tooltip } from './ui/Tooltip.js';

const NAV = [
  { to: '/', label: 'Library', icon: LayoutGrid, end: true },
  { to: '/inbox', label: 'Inbox', icon: Inbox, end: false },
  { to: '/moodboards', label: 'Moodboards', icon: FolderHeart, end: false },
  { to: '/activity', label: 'Activity', icon: Activity, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
] as const;

export function Sidebar() {
  const collapsed = useUiStore((state) => state.sidebarCollapsed);
  const toggle = useUiStore((state) => state.toggleSidebar);
  const drawerOpen = useUiStore((state) => state.drawerOpen);
  const setDrawerOpen = useUiStore((state) => state.setDrawerOpen);
  const inbox = useInbox();

  const content = (
    <nav aria-label="Main navigation" className="flex h-full flex-col bg-surface">
      <div
        className={`flex h-14 shrink-0 items-center border-b border-border ${
          collapsed ? 'justify-center px-2' : 'gap-3 px-3'
        }`}
      >
        {collapsed ? (
          <button
            type="button"
            onClick={toggle}
            aria-label="Expand sidebar"
            className="hidden rounded-[var(--radius-control)] p-2 text-muted hover:bg-raised hover:text-accent lg:block"
          >
            <PanelLeftOpen size={18} />
          </button>
        ) : (
          <>
            <img src={assets.logo} alt="" className="h-7 w-7 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[12px] font-bold tracking-tight text-text">
                INSPIRING AGENT
              </p>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-accent">MCP</p>
            </div>
            <button
              type="button"
              onClick={toggle}
              aria-label="Collapse sidebar"
              className="hidden rounded-[var(--radius-control)] p-1.5 text-muted hover:bg-raised hover:text-text lg:block"
            >
              <PanelLeftClose size={17} />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation"
          className="rounded p-1.5 text-muted hover:bg-raised lg:hidden"
        >
          ✕
        </button>
      </div>

      <div className={`shrink-0 space-y-0.5 py-3 ${collapsed ? 'px-2' : 'px-2'}`}>
        {NAV.map(({ to, label, icon: Icon, end }) => {
          const link = (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setDrawerOpen(false)}
              className={`group relative flex h-10 items-center gap-3 rounded-[var(--radius-control)] px-3 text-[13px] font-medium text-muted transition-colors hover:bg-raised hover:text-text aria-[current=page]:bg-accent/10 aria-[current=page]:font-semibold aria-[current=page]:text-accent aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-2 aria-[current=page]:before:left-0 aria-[current=page]:before:w-0.5 aria-[current=page]:before:rounded-full aria-[current=page]:before:bg-accent ${
                collapsed ? 'justify-center px-0' : ''
              }`}
            >
              <Icon size={19} strokeWidth={1.7} className="shrink-0" />
              {!collapsed ? <span className="flex-1">{label}</span> : null}
              {!collapsed && label === 'Inbox' && (inbox.data?.total ?? 0) > 0 ? (
                <span className="rounded-chip bg-accent px-1.5 font-mono text-[10px] font-bold text-bg">
                  {inbox.data?.total}
                </span>
              ) : null}
              {!collapsed && label === 'Activity' ? (
                <span className="iam-pulse-dot h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              ) : null}
            </NavLink>
          );
          return collapsed ? (
            <Tooltip key={to} label={label}>
              {link}
            </Tooltip>
          ) : (
            link
          );
        })}
      </div>

      {!collapsed ? (
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-border pt-3">
          <FolderTree />
        </div>
      ) : (
        <div className="flex-1" />
      )}

      <div className="flex shrink-0 items-center gap-3 border-t border-border px-4 py-3">
        <Mascot size={28} noCelebrate />
        {!collapsed ? (
          <div className="min-w-0">
            <p className="truncate font-mono text-[11px] text-text">Give your agent taste.</p>
            <p className="font-mono text-[10px] text-muted">local · private</p>
          </div>
        ) : null}
      </div>
    </nav>
  );

  return (
    <>
      <aside
        className={`sticky top-0 z-20 hidden h-screen min-w-0 shrink-0 overflow-hidden border-r border-border transition-[width] duration-200 lg:block ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        {content}
      </aside>
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-border shadow-2xl">{content}</aside>
        </div>
      ) : null}
    </>
  );
}
