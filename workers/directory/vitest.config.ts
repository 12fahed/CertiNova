import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// Tests run inside workerd with a local D1. No network, no Docker. Every value is fake.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(new URL('./migrations', import.meta.url).pathname)
  const metricsMigrations = await readD1Migrations(
    new URL('./migrations-metrics', import.meta.url).pathname,
  )
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.toml' },
        miniflare: {
          // An empty database that backup tests restore into.
          d1Databases: { RESTORE: 'restore-test' },
          bindings: {
            TEST_MIGRATIONS: migrations,
            TEST_METRICS_MIGRATIONS: metricsMigrations,
            ALLOWED_ORIGINS: 'https://app.test,https://verify.test',
            SUPABASE_URL: 'https://supabase.test',
            SUPABASE_ANON_KEY: 'test-anon-key',
            DIRECTORY_SIGNING_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
            STORAGE_S3_ENDPOINT: 'https://storage.test/s3',
            STORAGE_S3_REGION: 'local',
            STORAGE_BUCKET_DESIGNS: 'design-snapshots',
            STORAGE_BUCKET_BACKUPS: 'backups',
            STORAGE_ACCESS_KEY_ID: 'test-access-key',
            STORAGE_SECRET_ACCESS_KEY: 'test-secret-key',
          },
        },
      }),
    ],
    test: {
      setupFiles: ['./test/apply-migrations.ts'],
    },
  }
})
