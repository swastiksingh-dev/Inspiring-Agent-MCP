import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const api = {
  target: 'http://127.0.0.1:4747',
  changeOrigin: true,
} as const;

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
