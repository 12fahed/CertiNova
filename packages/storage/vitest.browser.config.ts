import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

// Opens the real WASM database on OPFS in headless Chromium.
// Needs `pnpm exec playwright install chromium` once.
export default defineConfig({
  optimizeDeps: {
    include: ['fflate'],
    exclude: ['@sqlite.org/sqlite-wasm'],
  },
  worker: {
    format: 'es',
  },
  test: {
    include: ['src/**/*.browser.test.ts'],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [{ browser: 'chromium' }],
    },
  },
})
