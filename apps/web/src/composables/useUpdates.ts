import { inject, type App, type InjectionKey } from 'vue'
import type { Updates } from '@/lib/updates/updates.ts'

const key: InjectionKey<Updates | null> = Symbol('updates')

export function updatesPlugin(updates: Updates | null) {
  return {
    install(app: App): void {
      app.provide(key, updates)
    },
  }
}

/** Null on the web and in tests without the plugin. */
export function useUpdates(): Updates | null {
  return inject(key, null)
}
