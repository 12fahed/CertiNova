import { openLocalDatabase } from '@certinova/storage/web'
import { startApp } from './bootstrap.ts'
import { checkBrowserSupport } from './lib/browser-support.ts'
import './styles/main.css'

startApp({
  // Persistence is asked later, from the first thing the user creates.
  openDatabase: () => openLocalDatabase({ requestPersistence: false, appVersion: __APP_VERSION__ }),
  checkSupport: checkBrowserSupport,
})
