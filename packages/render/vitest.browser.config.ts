import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

// Loads harfbuzz.wasm and the bundled fonts over HTTP in headless Chromium, as the web app does.
// Needs `pnpm exec playwright install chromium` once.
// `pnpm test:golden:update` (or UPDATE_GOLDEN=1) rewrites the golden baselines.
export default defineConfig(({ mode }) => ({
  optimizeDeps: {
    include: [
      '@certinova/record > @noble/ed25519',
      '@certinova/record > @noble/hashes/sha2.js',
      'fontkit/core',
      'fontkit/formats/TTFFont',
      'jsqr',
      'pdf-lib',
      'pdfjs-dist',
    ],
  },
  test: {
    include: ['src/**/*.browser.test.ts'],
    // The golden tests print their measured differences.
    silent: false,
    provide: { updateGolden: mode === 'update-golden' || process.env['UPDATE_GOLDEN'] === '1' },
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [{ browser: 'chromium' }],
    },
  },
}))
