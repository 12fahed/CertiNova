import { defineConfig } from 'vitest/config'

// Runs the team adapter against the local Supabase stack. Start it first:
// pnpm exec supabase start -x studio,edge-runtime,logflare,vector,imgproxy,mailpit,supavisor,postgres-meta
export default defineConfig({
  test: {
    include: ['src/**/*.supabase.test.ts'],
    globalSetup: ['src/testing/supabase-setup.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
