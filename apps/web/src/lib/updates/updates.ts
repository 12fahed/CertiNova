import { readonly, shallowRef, type Ref } from 'vue'
import type { SettingsRepository } from '@certinova/storage'

/** A newer version, as the platform's updater found it. */
export interface AvailableUpdate {
  readonly version: string
  readonly currentVersion: string
  /** Release notes, shown as plain text. */
  readonly notes: string | null
  /** `install`: the app replaces itself. `release-page`: a package manager owns this copy. */
  readonly install: 'install' | 'release-page'
  /** The app exits while the installer runs (Windows), so work in progress ends at Install. */
  readonly exitsToInstall: boolean
}

export interface DownloadProgress {
  readonly downloaded: number
  readonly total: number | null
}

/** The platform's updater (desktop). Nothing is downloaded before `install`. */
export interface UpdateService {
  check(): Promise<AvailableUpdate | null>
  /** Downloads, verifies the signature and installs the update found by the last check. */
  install(onProgress: (progress: DownloadProgress) => void): Promise<void>
  restart(): Promise<void>
  openReleasePage(): Promise<void>
}

export type UpdateState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'checking' }
  | { readonly kind: 'up-to-date' }
  | { readonly kind: 'check-failed'; readonly message: string }
  | { readonly kind: 'available'; readonly update: AvailableUpdate }
  | {
      readonly kind: 'downloading'
      readonly update: AvailableUpdate
      readonly progress: DownloadProgress
    }
  | { readonly kind: 'installed'; readonly update: AvailableUpdate }
  | { readonly kind: 'install-failed'; readonly update: AvailableUpdate; readonly message: string }

export const AUTO_CHECK_KEY = 'updates.autoCheck'
export const LAST_CHECK_KEY = 'updates.lastCheckAt'
export const CHECK_INTERVAL_MS = 24 * 60 * 60_000

type Settings = Pick<SettingsRepository, 'get' | 'set'>

export interface UpdatesOptions {
  readonly service: UpdateService
  readonly now?: () => number
}

export interface Updates {
  readonly state: Readonly<Ref<UpdateState>>
  /** Whether the app checks on start. Null until the settings are read. */
  readonly autoCheck: Readonly<Ref<boolean | null>>
  /** True while the notice for a found update should be on screen. */
  readonly noticeOpen: Readonly<Ref<boolean>>
  /** Reads the settings and, when on and due, checks once (at most once a day). */
  attach(settings: Settings): Promise<void>
  setAutoCheck(on: boolean): Promise<void>
  /** A check the person asked for: the outcome shows, failures too. */
  checkNow(): Promise<void>
  install(): Promise<void>
  restart(): Promise<void>
  openReleasePage(): Promise<void>
  dismiss(): void
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Whether an automatic check is due: a day after the last one, or the clock went back. */
export function checkDue(lastCheckAt: unknown, now: number): boolean {
  if (typeof lastCheckAt !== 'number') return true
  return now - lastCheckAt >= CHECK_INTERVAL_MS || now < lastCheckAt
}

export function createUpdates(options: UpdatesOptions): Updates {
  const { service } = options
  const now = options.now ?? Date.now
  const state = shallowRef<UpdateState>({ kind: 'idle' })
  const autoCheck = shallowRef<boolean | null>(null)
  const noticeOpen = shallowRef(false)
  let settings: Settings | null = null

  const busy = () => ['checking', 'downloading', 'installed'].includes(state.value.kind)

  async function check(quiet: boolean): Promise<void> {
    if (busy()) return
    state.value = { kind: 'checking' }
    try {
      const update = await service.check()
      state.value = update ? { kind: 'available', update } : { kind: 'up-to-date' }
      noticeOpen.value = update !== null
    } catch (error) {
      // An automatic check that fails (offline, GitHub down) says nothing.
      state.value = quiet ? { kind: 'idle' } : { kind: 'check-failed', message: messageOf(error) }
    }
  }

  return {
    state: readonly(state),
    autoCheck: readonly(autoCheck),
    noticeOpen: readonly(noticeOpen),
    async attach(next) {
      settings = next
      const [enabled, last] = await Promise.all([
        next.get(AUTO_CHECK_KEY).catch(() => null),
        next.get(LAST_CHECK_KEY).catch(() => null),
      ])
      autoCheck.value = enabled !== false
      if (!autoCheck.value || !checkDue(last, now())) return
      await next.set(LAST_CHECK_KEY, now()).catch(() => undefined)
      await check(true)
    },
    async setAutoCheck(on) {
      autoCheck.value = on
      await settings?.set(AUTO_CHECK_KEY, on)
    },
    async checkNow() {
      await check(false)
      await settings?.set(LAST_CHECK_KEY, now()).catch(() => undefined)
    },
    async install() {
      const current = state.value
      if (current.kind !== 'available' && current.kind !== 'install-failed') return
      const { update } = current
      if (update.install !== 'install') return
      noticeOpen.value = true
      state.value = { kind: 'downloading', update, progress: { downloaded: 0, total: null } }
      try {
        await service.install((progress) => {
          state.value = { kind: 'downloading', update, progress }
        })
        state.value = { kind: 'installed', update }
      } catch (error) {
        state.value = { kind: 'install-failed', update, message: messageOf(error) }
      }
    },
    restart: () => service.restart(),
    openReleasePage: () => service.openReleasePage(),
    dismiss() {
      noticeOpen.value = false
    },
  }
}
