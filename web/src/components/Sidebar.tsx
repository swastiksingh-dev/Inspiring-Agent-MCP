import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  BookOpen,
  FolderHeart,
  Inbox,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useInbox } from '../api/hooks.js';
import { assets } from '../assets.js';
import { Mascot } from '../motion/Mascot.js';
import { useMotionPreference } from '../motion/useReducedMotion.js';
import { badgePop, navIndicator, springSoft } from '../motion/variants.js';
import { useUiStore } from '../store.js';
import { FolderTree } from './FolderTree.js';
import { Tooltip } from './ui/Tooltip.js';

const NAV = [
  { to: '/', label: 'Library', icon: LayoutGrid, end: true },
  { to: '/inbox', label: 'Inbox', icon: Inbox, end: false },
  { to: '/moodboards', label: 'Moodboards', icon: FolderHeart, end: false },
  { to: '/activity', label: 'Activity', icon: Activity, end: false },
  { to: '/skills', label: 'Skill', icon: BookOpen, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
] as const;

export function Sidebar() {
  const collapsed = useUiStore((state) => state.sidebarCollapsed);
  const toggle = useUiStore((state) => state.toggleSidebar);
  const drawerOpen = useUiStore((state) => state.drawerOpen);
  const setDrawerOpen = useUiStore((state) => state.setDrawerOpen);
  const reduced = useMotionPreference();
  const { pathname } = useLocation();
  const inbox = useInbox();

  const content = (surface: 'desktop' | 'mobile') => (
    <nav aria-label="Main navigation" className="flex h-full flex-col bg-surface">
      <div
        className={`flex h-14 shrink-0 items-center border-b border-border ${
          collapsed ? 'justify-center px-2' : 'gap-3 px-3'
        }`}
      >
        {collapsed ? (
          <motion.button
            type="button"
            whileTap={reduced ? undefined : { scale: 0.92 }}
            onClick={toggle}
            aria-label="Expand sidebar"
            className="hidden rounded-[var(--radius-control)] p-2 text-muted hover:bg-raised hover:text-accent lg:block"
          >
            <PanelLeftOpen size={18} />
          </motion.button>
        ) : (
          <>
            <motion.img
              src={assets.logo}
              alt=""
              className="h-7 w-7 shrink-0"
              animate={reduced ? undefined : { rotate: [0, 6, 0, -4, 0] }}
              transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
            />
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

      <div className="shrink-0 space-y-0.5 py-3">
        {NAV.map(({ to, label, icon: Icon, end }, index) => {
          const active = to === '/' ? pathname === '/' : pathname.startsWith(to);
          const link = (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setDrawerOpen(false)}
              className={`group relative flex h-10 items-center gap-3 rounded-[var(--radius-control)] px-3 text-[13px] font-medium transition-colors hover:bg-raised hover:text-text ${
                active ? 'bg-accent/10 font-semibold text-accent' : 'text-muted'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              {active ? (
                <motion.span
                  layoutId={`sidebar-active-${surface}`}
                  variants={navIndicator}
                  initial={reduced ? false : 'rest'}
                  animate="active"
                  transition={reduced ? { duration: 0.1 } : springSoft}
                  className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent"
                  aria-hidden="true"
                />
              ) : null}
              <motion.span whileHover={reduced ? undefined : { scale: 1.12 }} transition={springSoft}>
                <Icon size={19} strokeWidth={1.7} className="shrink-0" />
              </motion.span>
              {!collapsed ? <span className="flex-1">{label}</span> : null}
              {!collapsed && label === 'Inbox' && (inbox.data?.total ?? 0) > 0 ? (
                <AnimatePresence>
                  <motion.span
                    key={inbox.data?.total}
                    variants={badgePop}
                    initial={reduced ? false : 'hidden'}
                    animate="visible"
                    className="rounded-chip bg-accent px-1.5 font-mono text-[10px] font-bold text-bg"
                  >
                    {inbox.data?.total}
                  </motion.span>
                </AnimatePresence>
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
            <motion.div
              key={`wrap-${to}`}
              initial={reduced ? false : { opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={reduced ? { duration: 0.1 } : { delay: index * 0.035, duration: 0.2 }}
            >
              {link}
            </motion.div>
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
      <motion.aside
        animate={{ width: collapsed ? 64 : 240 }}
        transition={reduced ? { duration: 0.1 } : springSoft}
        className="sticky top-0 z-20 hidden h-screen min-w-0 shrink-0 overflow-hidden border-r border-border lg:block"
      >
        {content('desktop')}
      </motion.aside>
      <AnimatePresence>
        {drawerOpen ? (
          <motion.div
            key="drawer"
            className="fixed inset-0 z-50 lg:hidden"
            initial={reduced ? { opacity: 0 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
            <motion.aside
              initial={reduced ? { opacity: 0 } : { x: '-100%' }}
              animate={reduced ? { opacity: 1 } : { x: 0 }}
              exit={reduced ? { opacity: 0 } : { x: '-100%' }}
              transition={reduced ? { duration: 0.1 } : springSoft}
              className="absolute inset-y-0 left-0 w-72 border-r border-border shadow-2xl"
            >
              {content('mobile')}
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
