import { invoke } from '@tauri-apps/api/core'
import { startApp } from '@/bootstrap.ts'
import { openDesktopDatabase } from './platform/database.ts'
import { systemFontSource } from './platform/fonts.ts'
import { blobSaver, chooseFolder, chooseSaveSink, downloader } from './platform/outputs.ts'
import './desktop.css'

// No browser support check: the app ships with its engine's features known.
const started = startApp({
  openDatabase: () => openDesktopDatabase(invoke, __APP_VERSION__),
  issueEnv: {
    chooseSink: chooseSaveSink(invoke),
    chooseFolder: chooseFolder(invoke),
    sinkKind: () => 'file',
    download: downloader(invoke),
  },
  saveFile: blobSaver(invoke),
  systemFonts: systemFontSource(invoke),
})

// Smoke builds only (VITE_DESKTOP_SMOKE=true); Vite drops this from normal builds.
if (import.meta.env.VITE_DESKTOP_SMOKE === 'true') {
  void import('./smoke.ts').then(({ runSmoke }) => runSmoke(invoke, started))
}
