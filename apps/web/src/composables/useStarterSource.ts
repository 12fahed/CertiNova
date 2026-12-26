import { inject, type App, type InjectionKey } from 'vue'
import { emptyStarterSource, type StarterSource } from '@/lib/studio/starter-source.ts'

const key: InjectionKey<StarterSource> = Symbol('starter-source')

/** `app.use(starterSourcePlugin(source))` makes starter designs show in the new-design dialog. */
export function starterSourcePlugin(source: StarterSource) {
  return {
    install(app: App): void {
      app.provide(key, source)
    },
  }
}

export function useStarterSource(): StarterSource {
  return inject(key, emptyStarterSource)
}
