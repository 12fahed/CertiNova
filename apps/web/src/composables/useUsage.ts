import { inject, type App, type InjectionKey } from 'vue'
import type { UsageTracker } from '@/lib/usage/index.ts'

const key: InjectionKey<UsageTracker> = Symbol('usage')

export function usagePlugin(tracker: UsageTracker) {
  return {
    install(app: App): void {
      app.provide(key, tracker)
    },
  }
}

/** Null in tests and builds that leave usage out. */
export function useUsage(): UsageTracker | null {
  return inject(key, null)
}
