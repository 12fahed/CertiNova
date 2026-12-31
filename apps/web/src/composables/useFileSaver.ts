import { inject, type App, type InjectionKey } from 'vue'
import { downloadBlob } from '@/lib/download.ts'

/**
 * Saves a file the person asked for, such as a backup. Returns the name it was saved as, or
 * null when the person closed the save dialog.
 */
export type FileSaver = (blob: Blob, name: string) => Promise<string | null>

/** The browser's download: no dialog to cancel, so it always answers with the name. */
export const downloadSaver: FileSaver = async (blob, name) => {
  downloadBlob(blob, name)
  return name
}

const key: InjectionKey<FileSaver> = Symbol('file-saver')

export function fileSaverPlugin(saver: FileSaver = downloadSaver) {
  return {
    install(app: App): void {
      app.provide(key, saver)
    },
  }
}

export function useFileSaver(): FileSaver {
  return inject(key, downloadSaver)
}
