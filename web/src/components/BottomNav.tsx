import { FolderHeart, LayoutGrid, Menu, Plus, Inbox } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useInbox } from '../api/hooks.js';
import { useUiStore } from '../store.js';

export function BottomNav() {
  const inbox = useInbox();
  const setDrawerOpen = useUiStore((state) => state.setDrawerOpen);
  const setUploadOpen = useUiStore((state) => state.setUploadOpen);
  const link = (to: string, label: string, Icon: typeof LayoutGrid, badge?: number) => (
    <NavLink
      key={to}
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        `relative flex min-h-11 flex-1 flex-col items-center justify-center gap-1 text-[10px] font-medium ${
          isActive ? 'text-accent' : 'text-muted'
        }`
      }
    >
      <Icon size={20} strokeWidth={1.7} />
      <span>{label}</span>
      {badge ? (
        <span className="absolute right-[22%] top-1 rounded-full bg-accent px-1 font-mono text-[9px] text-bg">
          {badge}
        </span>
      ) : null}
    </NavLink>
  );

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 flex h-16 items-stretch border-t border-border bg-surface/95 backdrop-blur lg:hidden"
    >
      {link('/', 'Library', LayoutGrid)}
      {link('/inbox', 'Inbox', Inbox, inbox.data?.total)}
      {/* Reserve the centre for the upload FAB. */}
      <span aria-hidden="true" className="w-14 shrink-0" />
      {link('/moodboards', 'Boards', FolderHeart)}
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        className="flex min-h-11 flex-1 flex-col items-center justify-center gap-1 text-[10px] text-muted"
      >
        <Menu size={20} strokeWidth={1.7} />
        More
      </button>
      <button
        type="button"
        onClick={() => setUploadOpen(true)}
        aria-label="Upload"
        className="absolute -top-6 left-1/2 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full border-4 border-surface bg-accent text-bg shadow-[0_8px_24px_rgba(232,128,95,0.4)]"
      >
        <Plus size={22} />
      </button>
    </nav>
  );
}
