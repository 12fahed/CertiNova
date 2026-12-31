import type { InstalledFont, SystemFontSource } from '@/composables/useSystemFonts.ts'
import { bytesOf, messageOf, type Invoke } from './ipc.ts'

/** Fonts installed on the computer, listed once per run of the app. */
export function systemFontSource(invoke: Invoke): SystemFontSource {
  let listed: Promise<readonly InstalledFont[]> | null = null
  return {
    list() {
      listed ??= (invoke('system_fonts') as Promise<InstalledFont[]>).catch((error: unknown) => {
        listed = null
        throw new Error(messageOf(error), { cause: error })
      })
      return listed
    },
    async read(font) {
      try {
        return bytesOf(await invoke('system_font_read', { id: font.id }))
      } catch (error) {
        throw new Error(messageOf(error), { cause: error })
      }
    },
  }
}
