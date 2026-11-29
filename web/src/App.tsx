import { AnimatePresence, motion } from 'framer-motion';
import { lazy, Suspense, useEffect, useRef, type ComponentType } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useFolders, useSettings } from './api/hooks.js';
import { checkForUpdates } from './api/updates.js';
import { BottomNav } from './components/BottomNav.js';
import { AiChatPanel } from './components/AiChatPanel.js';
import { CommandPalette } from './components/CommandPalette.js';
import { Dialog } from './components/ui/Dialog.js';
import { ErrorBoundary } from './components/ui/ErrorBoundary.js';
import { LinkProgressStack } from './components/LinkProgressStack.js';
import { Sidebar } from './components/Sidebar.js';
import { Topbar } from './components/Topbar.js';
import { ToastStack } from './components/ui/Toast.js';
import { UploadDropzone } from './components/UploadDropzone.js';
import { pageFade } from './motion/variants.js';
import { useMotionPreference } from './motion/useReducedMotion.js';
import { useUiStore } from './store.js';

const screen = <T extends object>(loader: () => Promise<T>, name: keyof T) =>
  lazy(async () => ({ default: (await loader())[name] as ComponentType }));
const HomeScreen = screen(() => import('./screens/HomeScreen.js'), 'HomeScreen');
const FolderScreen = screen(() => import('./screens/FolderScreen.js'), 'FolderScreen');
const ItemDetailScreen = screen(() => import('./screens/ItemDetailScreen.js'), 'ItemDetailScreen');
const InboxScreen = screen(() => import('./screens/InboxScreen.js'), 'InboxScreen');
const MoodboardsScreen = screen(() => import('./screens/MoodboardsScreen.js'), 'MoodboardsScreen');
const ActivityScreen = screen(() => import('./screens/ActivityScreen.js'), 'ActivityScreen');
const SettingsScreen = screen(() => import('./screens/SettingsScreen.js'), 'SettingsScreen');
const OnboardingScreen = screen(() => import('./screens/OnboardingScreen.js'), 'OnboardingScreen');
const SkillScreen = screen(() => import('./screens/SkillScreen.js'), 'SkillScreen');

export function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const settings = useSettings();
  const folders = useFolders(undefined, 10);
  const reduced = useMotionPreference();
  const setTheme = useUiStore((state) => state.setTheme);
  const setReducedMotion = useUiStore((state) => state.setReducedMotion);
  const setPaletteOpen = useUiStore((state) => state.setPaletteOpen);
  const setShortcutsOpen = useUiStore((state) => state.setShortcutsOpen);
  const setDrawerOpen = useUiStore((state) => state.setDrawerOpen);
  const setAiPanelOpen = useUiStore((state) => state.setAiPanelOpen);
  const shortcutsOpen = useUiStore((state) => state.shortcutsOpen);
  const pushToast = useUiStore((state) => state.pushToast);
  const updateChecked = useRef(false);

  useEffect(() => {
    if (!settings.data) return;
    setTheme(settings.data.theme);
    setReducedMotion(settings.data.reducedMotion);
    document.documentElement.dataset.theme = settings.data.theme;
  }, [settings.data, setTheme, setReducedMotion]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable === true;

      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setAiPanelOpen(true);
      } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen(true);
      } else if (event.key === '/' && !typing) {
        event.preventDefault();
        const input = document.querySelector<HTMLInputElement>('[data-search-input]');
        input?.focus();
        input?.select();
      } else if (event.key.toLowerCase() === 'k' && !typing) {
        // Convenience shortcut on layouts where Ctrl/Cmd+K is owned by the browser.
        event.preventDefault();
        setPaletteOpen(true);
      } else if (event.key === '?' && !typing) {
        event.preventDefault();
        setShortcutsOpen(true);
      } else if (event.key === 'Escape') {
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setDrawerOpen(false);
        setAiPanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setPaletteOpen, setShortcutsOpen, setDrawerOpen, setAiPanelOpen, location.pathname]);

  useEffect(() => {
    document.querySelector<HTMLElement>('main h1')?.focus();
  }, [location.pathname]);

  useEffect(() => {
    if (updateChecked.current) return;
    updateChecked.current = true;
    void checkForUpdates().then((info) => {
      if (!info?.available) return;
      pushToast({
        title: `Update available · v${info.latest}`,
        message: `You are running v${info.current}.`,
        tone: 'info',
        actionLabel: 'View on npm',
        onAction: () => window.open('https://www.npmjs.com/package/inspiring-agent-mcp', '_blank', 'noopener,noreferrer'),
      });
    });
  }, [pushToast]);

  // First run: empty library + no saved flag → onboarding. Replay from Settings/Home.
  useEffect(() => {
    if (
      location.pathname === '/' &&
      !localStorage.getItem('iam-onboarded') &&
      folders.data?.folders.length === 0
    ) {
      navigate('/onboarding', { replace: true });
    }
  }, [location.pathname, folders.data?.folders.length, navigate]);

  return (
    <div className="relative z-10 flex min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-control focus:bg-accent focus:px-4 focus:py-2 focus:font-mono focus:text-sm focus:text-bg"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main id="main-content" className="min-h-0 flex-1 outline-none" tabIndex={-1}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              variants={pageFade}
              initial={reduced ? false : 'hidden'}
              animate="visible"
              exit="exit"
            >
              <ErrorBoundary>
              <Suspense
                fallback={
                  <div className="flex h-64 items-center justify-center font-mono text-[13px] text-muted">
                    <span className="mr-2 h-3 w-3 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                    Loading screen…
                  </div>
                }
              >
                <Routes location={location}>
                  <Route path="/" element={<HomeScreen />} />
                  <Route path="/folder/:id" element={<FolderScreen />} />
                  <Route path="/item/:id" element={<ItemDetailScreen />} />
                  <Route path="/inbox" element={<InboxScreen />} />
                  <Route path="/moodboards" element={<MoodboardsScreen />} />
                  <Route path="/moodboards/:id" element={<MoodboardsScreen />} />
                  <Route path="/activity" element={<ActivityScreen />} />
                  <Route path="/settings" element={<SettingsScreen />} />
                  <Route path="/onboarding" element={<OnboardingScreen />} />
                  <Route path="/skills" element={<SkillScreen />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <BottomNav />
      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} title="Keyboard shortcuts" description="Everything in the dashboard is reachable without a mouse.">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[13px]">
          {[
            ['/', 'Focus search'],
            ['K / ⌘K', 'Command palette'],
            ['Ctrl/Cmd + Shift + A', 'AI assistant'],
            ['Esc', 'Close panel or palette'],
            ['?', 'This help'],
            ['A / D', 'Approve / delete (Inbox)'],
            ['J / K', 'Next / previous (Inbox)'],
            ['F2', 'Rename folder'],
            ['Alt + ↑/↓', 'Reorder folder'],
            ['1–5', 'Set rating on a reference'],
          ].map(([key, label]) => (
            <div key={key} className="contents">
              <dt className="font-mono text-accent">{key}</dt>
              <dd className="text-muted">{label}</dd>
            </div>
          ))}
        </dl>
      </Dialog>
      <CommandPalette />
      <AiChatPanel />
      <ToastStack />
      <LinkProgressStack />
      <UploadDropzone />
    </div>
  );
}
