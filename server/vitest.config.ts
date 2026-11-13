import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Each test file starts its own in-memory Postgres; give the first start some room.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
})
