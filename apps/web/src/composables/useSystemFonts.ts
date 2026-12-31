import { inject, type App, type InjectionKey } from 'vue'

/** A font installed on the computer (desktop). */
export interface InstalledFont {
  readonly id: number
  readonly family: string
  /** "Bold Italic", or "Regular". */
  readonly style: string
  /** What the person reads, e.g. "Noto Sans Bold". */
  readonly label: string
  /** Cut out of a font collection (.ttc) into a font file of its own. */
  readonly fromCollection: boolean
}

/** Lists installed fonts and reads one face as a TTF or OTF file. */
export interface SystemFontSource {
  list(): Promise<readonly InstalledFont[]>
  read(font: InstalledFont): Promise<Uint8Array>
}

const key: InjectionKey<SystemFontSource | null> = Symbol('system-fonts')

export function systemFontsPlugin(source: SystemFontSource | null) {
  return {
    install(app: App): void {
      app.provide(key, source)
    },
  }
}

/** Null on the web and in tests without the plugin. */
export function useSystemFonts(): SystemFontSource | null {
  return inject(key, null)
}
