# Frontend — Component Architecture

> **Purpose:** React structure, state ownership, and data flow. **Read with:**
> `UI_UX_SPECIFICATION.md`, `backend/REST_API_SPEC.md`, `backend/SERVER_ARCHITECTURE.md` (§6 SSE).
> **Stack:** React 19, Vite 8, Tailwind v4, Radix, TanStack Query 5, Zustand 5, Framer Motion.

## 1. State ownership (the rule that prevents bugs)

| State | Owner | Why |
|---|---|---|
| Server data (folders, items, search, moodboards, usage, settings) | **TanStack Query** (hooks in `api/hooks.ts`) | Caching, refetch, pagination, SSE invalidation in one place |
| Live events | **SSE subscription** (`api/events.ts`) → `queryClient.invalidateQueries()` | Server is truth; client refetches. Never mirror SSE payloads into local state. |
| UI-only state (sidebar collapsed, palette open, selection, filters, theme, reduced-motion) | **Zustand** (`store.ts`) | Small, synchronous, no server round-trips |
| Form state (upload metadata, taste editor draft) | **Local component state** | Discarded on unmount; autosave writes through mutations |
| URL state (current folder, selected item, board) | **Router params** (React Router or hash — pick one in Session 2, record in handoff) | Deep-linkable, back-button correct |

**Forbidden:** duplicating server data in Zustand; fetching in `useEffect` instead of Query;
storing file blobs in state (use `/files/*` URLs + `<img>`/`<video>`).

## 2. Component tree (top level)

```text
App (providers: QueryClient, Theme, Motion)
├── Shell
│   ├── Sidebar (Nav, FolderTree, ActivityPulse)
│   ├── Topbar (SearchInput, FilterChips, UploadButton, InboxBadge, PaletteTrigger)
│   └── <Outlet /> (router)
│       ├── HomeScreen (Hero, Stats, ItemGrid)
│       ├── FolderScreen (Breadcrumbs, SubfolderTiles, TastePanel, ItemGrid)
│       ├── ItemDetailScreen (Preview, FrameStrip, MetadataPanel, UsagePanel)
│       ├── InboxScreen (QueueList, BulkBar)
│       ├── MoodboardsScreen (BoardList / BoardCanvas)
│       ├── ActivityScreen (FeedList)
│       ├── SettingsScreen (SettingsForm, BackupPanel, DangerZone)
│       └── OnboardingScreen (Step1Categories, Step2Upload, Step3Connect)
├── CommandPalette (global)
├── ToastStack (global)
└── UploadDropzone (global — accepts drops anywhere, shows progress)
```

- **Screens** (`screens/`) compose **components** (`components/`). Screens own data fetching
  (Query hooks); components are presentational + callbacks. No screen imports another screen.
- **Shared primitives** (`components/ui/`): Button, Card, Dialog, Sheet, Tabs, Tooltip,
  Toast, Input, Chips, Stars, Skeleton, EmptyState, ErrorState. Built on Radix + tokens.
- **Feature components:** FolderTree, ItemCard, ItemGrid, TasteEditor, FrameStrip,
  MoodboardCanvas, ActivityFeed, UploadQueue. Each < ~250 lines; split if larger.

## 3. API layer (`web/src/api/`)

- `client.ts`: typed `fetch` wrapper mirroring `REST_API_SPEC.md` exactly
  (methods, paths, shapes). Throws `ApiError { code, message }` from the error envelope.
  Base URL: `/api` (Vite dev proxy → `127.0.0.1:4747`; prod same-origin).
- `hooks.ts`: one hook per query/mutation (`useFolders`, `useItems`, `useSearch`,
  `useApproveInbox`, …). Query keys: `['folders']`, `['items', filters]`, `['item', id]`,
  `['inbox']`, `['moodboards']`, `['settings']`. Mutations invalidate affected keys on success.
- `events.ts`: single `EventSource('/api/events')` subscription; maps event types to
  invalidations (`item.*` → items+folders counts; `inbox.received` → inbox + badge;
  `analysis.*` → item detail + card; `taste.updated` → taste query). Reconnects with backoff;
  on reconnect, invalidates everything (cheap, correct).

## 4. Assets (`web/src/assets.ts`) — single swap point

```ts
export const assets = {
  banner: '/assets/banner.png', mascot: '/assets/mascot.png',
  mascotSprite: '/assets/mascot-sprite.png', logo: '/assets/logo-mark.svg',
  heroAscii: '/assets/hero-ascii.png', emptyLibrary: '/assets/empty-library.png',
  emptyInbox: '/assets/empty-inbox.png',
};
```

Session 2 ships placeholder SVGs/PNGs at these paths; Session 3 drops in real assets
(`github/BRAND_ASSETS.md`) and updates **only this file**. No component hardcodes an asset path.

## 5. Motion (`web/src/motion/`)

- `variants.ts`: shared Framer Motion variants (card stagger, fade-up, sheet, palette…).
- `useReducedMotion.ts`: wraps Framer Motion's hook + Settings toggle → sets
  `data-motion` on `<html>`.
- `AsciiHero.tsx` (M-01 canvas), `Mascot.tsx` (M-02/M-03 sprite states).
- All durations/easings from `MOTION_DESIGN.md` tokens — no inline magic numbers.

## 6. File map (Session 2 creates all of this)

```text
web/
├── index.html  vite.config.ts  tailwind.css
└── src/
    ├── main.tsx  App.tsx  store.ts  assets.ts
    ├── api/client.ts  api/hooks.ts  api/events.ts
    ├── components/ui/ (Button, Card, Dialog, Sheet, Tabs, Tooltip, Toast, Input, …)
    ├── components/ (FolderTree, ItemCard, ItemGrid, TasteEditor, FrameStrip, …)
    ├── screens/ (Home, Folder, ItemDetail, Inbox, Moodboards, Activity, Settings, Onboarding)
    └── motion/ (variants.ts, useReducedMotion.ts, AsciiHero.tsx, Mascot.tsx)
```

## 7. Testing hooks

- Components render with QueryClientProvider + mock `client.ts` (MSW or manual mocks —
  pick one, record in handoff). Playwright tests drive the real server (see TESTING_STRATEGY.md).
- Every interactive component MUST be keyboard-operable (see ACCESSIBILITY.md checklist).
