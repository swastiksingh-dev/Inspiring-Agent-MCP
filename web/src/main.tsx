import '@fontsource/geist-mono/latin-400.css';
import '@fontsource/geist-mono/latin-500.css';
import '@fontsource/geist-mono/latin-600.css';
import '@fontsource/geist-mono/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '../tailwind.css';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { startEventStream } from './api/events.js';
import { App } from './App.js';
import { TooltipProvider } from './components/ui/Tooltip.js';

// A rebuild changes hashed chunk names. If an open tab holds a stale chunk,
// reload once instead of showing "This screen could not load".
let recovered = false;
function recoverFromStaleChunk(reason: unknown): void {
  const message = reason instanceof Error ? reason.message : String(reason ?? '');
  if (recovered || !/dynamically imported module|chunkloaderror|loading chunk/i.test(message)) return;
  recovered = true;
  window.location.reload();
}
window.addEventListener('unhandledrejection', (event) => recoverFromStaleChunk(event.reason));
window.addEventListener('error', (event) => recoverFromStaleChunk(event.message));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 5_000, retry: 1, refetchOnWindowFocus: true },
  },
});

startEventStream(queryClient);

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root is missing.');

createRoot(container).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
