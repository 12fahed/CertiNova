import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/source-serif-4'
import { createApp } from 'vue'
import { createDirectoryClient } from '@certinova/directory-client'
import App from './App.vue'
import { servicesKey, type VerifyServices } from './composables/services.ts'
import { checkCertificate } from './lib/check.ts'
import { configFrom } from './lib/config.ts'
import { todayNumber } from './lib/days.ts'
import { getQrReader } from './lib/qr/reader.ts'
import { browserStorage, createSequenceStore } from './lib/revocation-sequences.ts'
import './styles/main.css'

const config = configFrom(import.meta.env)
const directory = config.directoryUrl
  ? createDirectoryClient({ baseUrl: config.directoryUrl })
  : null
const sequences = createSequenceStore(browserStorage())

const services: VerifyServices = {
  directory,
  check: (fragment) =>
    checkCertificate(fragment, {
      directory,
      directoryKeys: config.directoryKeys,
      today: todayNumber(),
      sequences,
    }),
  qrReader: () => getQrReader(),
  loadRedraw: () => import('./lib/redraw/index.ts'),
}

// Follow the system's light or dark setting.
const dark = window.matchMedia('(prefers-color-scheme: dark)')
const applyScheme = () => document.documentElement.classList.toggle('dark', dark.matches)
dark.addEventListener('change', applyScheme)
applyScheme()

createApp(App).provide(servicesKey, services).mount('#app')
