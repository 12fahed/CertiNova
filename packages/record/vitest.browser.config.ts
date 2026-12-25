import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

// Runs the same tests in headless Chromium. Needs `pnpm exec playwright install chromium` once.
export default defineConfig({
  test: {
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [{ browser: 'chromium' }],
    },
  },
})
