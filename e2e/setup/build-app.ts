// Production build of one app for the E2E run: `node build-app.ts <web|verify> <outDir> <envDir>`.
// The VITE_ variables come from this process's environment only: envDir points at an empty
// folder, so a developer's apps/*/.env.local never reaches the test build.
import { join } from 'node:path'
import { build } from 'vite'
import { ROOT } from './env.ts'

const [app, outDir, envDir] = process.argv.slice(2)
if ((app !== 'web' && app !== 'verify') || !outDir || !envDir) {
  throw new Error('usage: build-app.ts <web|verify> <outDir> <envDir>')
}
const root = join(ROOT, 'apps', app)
await build({
  root,
  configFile: join(root, 'vite.config.ts'),
  envDir,
  logLevel: 'warn',
  build: { outDir, emptyOutDir: true },
})
