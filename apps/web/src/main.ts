import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/source-serif-4'
import { openLocalDatabase } from '@certinova/storage/web'
import { createApp } from 'vue'
import { version } from '../package.json'
import App from './App.vue'
import { createCapabilities } from './composables/useCapabilities.ts'
import { leaveGuardPlugin } from './composables/useLeaveGuard.ts'
import { starterSourcePlugin } from './composables/useStarterSource.ts'
import { reportUnsupported } from './composables/useSupportGate.ts'
import { createDatabase } from './database/database.ts'
import { checkBrowserSupport } from './lib/browser-support.ts'
import { followSystemColorScheme } from './lib/color-scheme.ts'
import { attachLeaveGuard, createLeaveGuard } from './lib/leave-guard.ts'
import { bundledStarterSource } from './lib/studio/bundled-starters.ts'
import { createAppRouter } from './router/index.ts'
import './styles/main.css'

followSystemColorScheme()

const router = createAppRouter()
const leaveGuard = createLeaveGuard()
attachLeaveGuard(router, leaveGuard)

// Persistence is asked later, from the first thing the user creates.
const database = createDatabase({
  open: () => openLocalDatabase({ requestPersistence: false, appVersion: version }),
  onUnsupported: (reason) => reportUnsupported([reason]),
})

createApp(App)
  .use(router)
  .use(createCapabilities())
  .use(leaveGuardPlugin(leaveGuard))
  .use(starterSourcePlugin(bundledStarterSource))
  .use(database)
  .mount('#app')

// Removed from production builds: Vite replaces import.meta.env.DEV with false.
if (import.meta.env.DEV) {
  void import('./dev/dev-tools.ts').then(({ createDevTools }) => {
    window.__certinovaDev = createDevTools(() => {
      const state = database.state.value
      if (state.status !== 'ready') throw new Error('The database is not open')
      return state.db.data
    })
  })
}

const support = checkBrowserSupport()
if (support.ok) void database.start()
else reportUnsupported(support.missing)
