import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Browser tests and the Supabase integration tests have their own configs.
    exclude: [...configDefaults.exclude, '**/*.browser.test.ts', '**/*.supabase.test.ts'],
  },
})
