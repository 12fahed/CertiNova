import { inject, shallowRef, type App, type InjectionKey, type ShallowRef } from 'vue'
import type { OpenResult, ReadyDatabase, UnsupportedReason } from '@certinova/storage/web'

export type DatabaseState =
  | { status: 'opening' }
  | { status: 'ready'; db: ReadyDatabase }
  | { status: 'busy'; cause: 'other-tab' | 'lock-lost'; takeOver: () => Promise<void> }
  | { status: 'unsupported'; reason: UnsupportedReason; message: string }

export interface DatabaseContext {
  readonly state: ShallowRef<DatabaseState>
  start(): Promise<void>
}

export interface DatabaseOptions {
  open: () => Promise<OpenResult>
  onUnsupported?: (reason: UnsupportedReason) => void
}

const key: InjectionKey<DatabaseContext> = Symbol('database')

/** Opens the device database once and follows it through busy, ready and lock-lost. */
export function createDatabase(options: DatabaseOptions) {
  const state = shallowRef<DatabaseState>({ status: 'opening' })
  let unsubscribe: (() => void) | null = null

  const busy = (
    cause: 'other-tab' | 'lock-lost',
    takeOver: () => Promise<OpenResult>,
  ): DatabaseState => ({
    status: 'busy',
    cause,
    takeOver: async () => {
      state.value = { status: 'opening' }
      accept(await takeOver())
    },
  })

  function accept(result: OpenResult): void {
    unsubscribe?.()
    unsubscribe = null
    switch (result.kind) {
      case 'ready':
        state.value = { status: 'ready', db: result }
        unsubscribe = result.onLockLost(({ takeOver }) => {
          state.value = busy('lock-lost', takeOver)
        })
        break
      case 'busy':
        state.value = busy('other-tab', result.takeOver)
        break
      case 'unsupported':
        state.value = { status: 'unsupported', reason: result.reason, message: result.message }
        options.onUnsupported?.(result.reason)
        break
    }
  }

  const context: DatabaseContext = {
    state,
    async start() {
      state.value = { status: 'opening' }
      accept(await options.open())
    },
  }

  return {
    ...context,
    install(app: App): void {
      app.provide(key, context)
    },
  }
}

/** Null where the plugin is not installed, e.g. on the unsupported-browser screen in tests. */
export function useOptionalDatabaseContext(): DatabaseContext | null {
  return inject(key, null)
}

export function useDatabaseContext(): DatabaseContext {
  const context = inject(key, null)
  if (!context) throw new Error('The database plugin is not installed')
  return context
}
