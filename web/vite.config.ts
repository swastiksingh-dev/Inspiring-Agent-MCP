import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type ProxyOptions } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const api: ProxyOptions = {
  target: 'http://127.0.0.1:4747',
  changeOrigin: true,
  // The server's Host/Origin guard is strict; a browser Origin from the Vite
  // dev port would be rejected. Strip it before forwarding.
  configure: (proxy) => {
    proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'));
  },
};

export default defineConfig({
  root,
  publicDir: `${root}public`,
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': api,
      '/files': api,
      '/mcp': api,
    },
  },
  build: {
    outDir: `${root}dist`,
    emptyOutDir: true,
  },
});
