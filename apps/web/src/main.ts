import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/source-serif-4'
import { openLocalDatabase } from '@certinova/storage/web'
import { createApp } from 'vue'
import App from './App.vue'
import { createAccountsHost } from './composables/accounts/useAccounts.ts'
import { issueEnvPlugin } from './composables/issue/useIssueEnv.ts'
import {
  createSigningServices,
  signingServicesPlugin,
} from './composables/signing/useSigningServices.ts'
import { createCapabilities } from './composables/useCapabilities.ts'
import { leaveGuardPlugin } from './composables/useLeaveGuard.ts'
import { starterSourcePlugin } from './composables/useStarterSource.ts'
import { reportUnsupported } from './composables/useSupportGate.ts'
import { usagePlugin } from './composables/useUsage.ts'
import { createDatabase } from './database/database.ts'
import { accountsConfigFrom, authOptionsFrom } from './lib/accounts/config.ts'
import { checkBrowserSupport } from './lib/browser-support.ts'
import { followAppErrors } from './lib/diagnostics/error-log.ts'
import { detectPlatform } from './lib/capabilities.ts'
import { followSystemColorScheme } from './lib/color-scheme.ts'
import { directoryUrlFrom, verifyOriginFrom } from './lib/signing/config.ts'
import { attachLeaveGuard, createLeaveGuard } from './lib/leave-guard.ts'
import { bundledStarterSource } from './lib/studio/bundled-starters.ts'
import {
  createUsageTracker,
  currentOsFamily,
  fetchTransport,
  followPageLifecycle,
} from './lib/usage/index.ts'
import { createAppRouter, guardAccountRoutes } from './router/index.ts'
import './styles/main.css'

followSystemColorScheme()

const router = createAppRouter()
const leaveGuard = createLeaveGuard()
attachLeaveGuard(router, leaveGuard)

// The desktop app never signs in.
const accountsConfig = detectPlatform() === 'web' ? accountsConfigFrom(import.meta.env) : null
// Verifiable certificates need accounts and the directory Worker.
const directoryUrl = accountsConfig ? directoryUrlFrom(import.meta.env) : null
// Anonymous usage counts (ADR 019) go to the directory Worker, with or without accounts.
const usageUrl = directoryUrlFrom(import.meta.env)
const usage = createUsageTracker({
  source: { platform: detectPlatform(), os: currentOsFamily(), version: __APP_VERSION__ },
  transport: usageUrl ? fetchTransport(usageUrl) : null,
})
followPageLifecycle(usage)
const capabilities = createCapabilities({
  accounts: accountsConfig !== null,
  directory: directoryUrl !== null,
})
guardAccountRoutes(router, () => capabilities.capabilities.value.signIn)

// Supabase stays out of the main bundle and out of builds without accounts.
const accounts = accountsConfig
  ? createAccountsHost(
      () =>
        import('./lib/accounts/accounts.ts').then(({ startAccounts, followAuthState }) => {
          const started = startAccounts(accountsConfig)
          followAuthState(started.auth, capabilities.auth)
          return started
        }),
      authOptionsFrom(import.meta.env),
    )
  : null

// Persistence is asked later, from the first thing the user creates.
const database = createDatabase({
  open: () => openLocalDatabase({ requestPersistence: false, appVersion: __APP_VERSION__ }),
  onUnsupported: (reason) => reportUnsupported([reason]),
})

const signing = createSigningServices({
  directoryUrl,
  accessToken: async () => (accounts ? (await accounts.start()).accessToken() : null),
})

const app = createApp(App)
followAppErrors(app)
if (accounts) app.use(accounts)
app
  .use(signingServicesPlugin(signing))
  .use(issueEnvPlugin({ verifyOrigin: verifyOriginFrom(import.meta.env), usage: usage.reporter }))
  .use(usagePlugin(usage))
  .use(router)
  .use(capabilities)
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

void accounts?.start().catch(() => undefined)

const support = checkBrowserSupport()
if (support.ok) void database.start()
else reportUnsupported(support.missing)
