import { defineConfig } from 'vite';

// Relative base so the build runs from any folder (CrazyGames uploads).
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
    rollupOptions: { input: 'index.html' },
  },
  server: { host: '127.0.0.1' },
});
