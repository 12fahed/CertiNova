import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/source-serif-4'
import { openLocalDatabase } from '@certinova/storage/web'
import { createApp } from 'vue'
import { version } from '../package.json'
import App from './App.vue'
import { createCapabilities } from './composables/useCapabilities.ts'
import { leaveGuardPlugin } from './composables/useLeaveGuard.ts'
import { reportUnsupported } from './composables/useSupportGate.ts'
import { createDatabase } from './database/database.ts'
import { checkBrowserSupport } from './lib/browser-support.ts'
import { followSystemColorScheme } from './lib/color-scheme.ts'
import { attachLeaveGuard, createLeaveGuard } from './lib/leave-guard.ts'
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
  .use(database)
  .mount('#app')

const support = checkBrowserSupport()
if (support.ok) void database.start()
else reportUnsupported(support.missing)
