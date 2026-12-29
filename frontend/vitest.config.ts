import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    pool: 'vmThreads',
    // Limit concurrent jsdom instances so user-event workflows can finish on shared machines.
    maxWorkers: 2,
    setupFiles: ['./src/test/setup.ts'],
    globals: false,
    testTimeout: 15000,
  },
})
