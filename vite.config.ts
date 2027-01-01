import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Zod brings its error messages in some fifty languages along. Nobody sees them here, and they are a fifth of the app's code. */
const noZodLocales: Plugin = {
  name: 'no-zod-locales',
  enforce: 'pre',
  resolveId: (source, importer) => (source === '../locales/index.js' && importer?.includes('/node_modules/zod/') ? '\0zod-locales' : undefined),
  load: (id) => (id === '\0zod-locales' ? 'export {};' : undefined),
};

export default defineConfig({
  plugins: [react(), noZodLocales],
  build: {
    // The course is most of the download and rarely changes, so app updates leave it cached.
    chunkSizeWarningLimit: 2000,
    rollupOptions: { output: { manualChunks: (id) => (/\/content\/(units\/|phrases\.json|stories\.json|talks\.json|book\.json|gym\.json|sounds\.json|real\.json)/.test(id) ? 'course' : undefined) } },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
  },
});
