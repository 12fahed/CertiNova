import { computed, inject, ref, type App, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import {
  capabilitiesFor,
  detectPlatform,
  type AuthState,
  type Capabilities,
  type Platform,
} from '@/lib/capabilities.ts'

export interface CapabilitiesContext {
  readonly capabilities: ComputedRef<Capabilities>
  /** Set by the auth layer. Ignored on desktop and without accounts. */
  readonly auth: Ref<AuthState>
}

const key: InjectionKey<CapabilitiesContext> = Symbol('capabilities')

export interface CapabilitiesOptions {
  platform?: Platform
  auth?: AuthState
  /** Whether this build has accounts (the Supabase variables). Defaults to true. */
  accounts?: boolean
  /** Whether this build knows the directory (`VITE_DIRECTORY_URL`). Defaults to true. */
  directory?: boolean
}

export function createCapabilities(options: CapabilitiesOptions = {}) {
  const platform = options.platform ?? detectPlatform()
  const accounts = options.accounts ?? true
  const directory = options.directory ?? true
  const auth = ref<AuthState>(options.auth ?? 'signed-out')
  const context: CapabilitiesContext = {
    auth,
    capabilities: computed(() => capabilitiesFor(platform, auth.value, accounts, directory)),
  }
  return {
    ...context,
    install(app: App): void {
      app.provide(key, context)
    },
  }
}

export function useCapabilities(): ComputedRef<Capabilities> {
  return useCapabilitiesContext().capabilities
}

/** Null outside the app, e.g. in a component test without the plugin. */
export function useOptionalCapabilities(): ComputedRef<Capabilities> | null {
  return inject(key, null)?.capabilities ?? null
}

export function useCapabilitiesContext(): CapabilitiesContext {
  const context = inject(key, null)
  if (!context) throw new Error('useCapabilities() needs the capabilities plugin')
  return context
}
