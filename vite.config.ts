import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // The course is most of the download and rarely changes, so app updates leave it cached.
    chunkSizeWarningLimit: 2000,
    rollupOptions: { output: { manualChunks: (id) => (/\/content\/(units\/|phrases\.json|stories\.json)/.test(id) ? 'course' : undefined) } },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
  },
});
