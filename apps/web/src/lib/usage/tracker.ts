import { readonly, shallowRef, type Ref } from 'vue'
import { utcDay } from '@certinova/directory-client'
import type { OutboxRepository, UsageInstall, UsageRepository } from '@certinova/storage'
import type { UsageReporter } from '@/lib/generate/usage.ts'
import { queuedPayload, type UsageSource } from './events.ts'
import { pruneOutbox, UsageSender, type FlushTrigger, type Timers } from './sender.ts'
import type { UsageTransport } from './transport.ts'

/** The device database parts usage needs. */
export interface UsageStore {
  readonly outbox: Pick<OutboxRepository, 'enqueue' | 'due' | 'remove' | 'prune'>
  readonly usage: UsageRepository
}

export interface UsageTrackerOptions {
  readonly source: UsageSource
  readonly transport: UsageTransport | null
  readonly now?: () => number
  readonly random?: () => number
  readonly timers?: Timers
  /** Delay before sending a newly queued event, so several go in one request. */
  readonly queuedDelayMs?: number
}

export interface UsageTracker {
  /** True while the first-run notice should be on screen. */
  readonly noticeVisible: Readonly<Ref<boolean>>
  /** Opens usage on the device database: install ID, `app_opened`, first send. */
  attach(store: UsageStore): Promise<void>
  detach(): void
  /** Queues `generate` events. Never throws. */
  readonly reporter: UsageReporter
  /** The notice was rendered: sending may start. */
  noticeShown(): Promise<void>
  dismissNotice(): Promise<void>
  flush(trigger: FlushTrigger): Promise<void>
}

export const SEND_INTERVAL_MS = 5 * 60_000

const browserTimers: Timers = {
  set: (callback, ms) => setTimeout(callback, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

/**
 * Anonymous usage counting (ADR 019). Events queue in the device outbox from the start; nothing
 * is sent until the notice has been shown once. Errors never reach the user.
 */
export function createUsageTracker(options: UsageTrackerOptions): UsageTracker {
  const now = options.now ?? Date.now
  const timers = options.timers ?? browserTimers
  const queuedDelayMs = options.queuedDelayMs ?? 2000
  const noticeVisible = shallowRef(false)
  let store: UsageStore | null = null
  let install: UsageInstall | null = null
  let generation = 0
  let queuedTimer: unknown = null

  const sender = new UsageSender({
    outbox: () => store?.outbox ?? null,
    transport: options.transport,
    maySend: () => install?.noticeShownAt != null,
    now,
    random: options.random ?? Math.random,
    timers,
  })

  async function enqueue(
    target: UsageStore,
    kind: 'generate' | 'app_opened',
    generate?: Parameters<typeof queuedPayload>[2],
  ): Promise<void> {
    const installId = (install ?? (await target.usage.install())).installId
    await target.outbox.enqueue(kind, queuedPayload(options.source, installId, generate))
    await pruneOutbox(target.outbox, now())
    if (queuedTimer !== null) timers.clear(queuedTimer)
    queuedTimer = timers.set(() => {
      queuedTimer = null
      void sender.flush('queued')
    }, queuedDelayMs)
  }

  return {
    noticeVisible: readonly(noticeVisible),

    async attach(next) {
      const current = ++generation
      store = next
      try {
        const loaded = await next.usage.install()
        if (current !== generation) return
        install = loaded
        noticeVisible.value = loaded.noticeDismissedAt === null
        if (await next.usage.claimAppOpened(utcDay(now()))) await enqueue(next, 'app_opened')
        else await pruneOutbox(next.outbox, now())
        if (current === generation) await sender.flush('start')
      } catch {
        // Counting must never get in the way.
      }
    },

    detach() {
      generation++
      store = null
      install = null
      noticeVisible.value = false
      if (queuedTimer !== null) timers.clear(queuedTimer)
      queuedTimer = null
      sender.reset()
    },

    reporter: {
      generate(event) {
        const target = store
        if (!target) return
        void enqueue(target, 'generate', { count: event.count, format: event.format }).catch(
          () => undefined,
        )
      },
    },

    async noticeShown() {
      const target = store
      if (!target || install?.noticeShownAt != null) return
      try {
        install = await target.usage.noticeShown()
        await sender.flush('notice')
      } catch {
        // Try again next time the notice renders.
      }
    },

    async dismissNotice() {
      noticeVisible.value = false
      const target = store
      if (!target) return
      try {
        install = await target.usage.dismissNotice()
        await sender.flush('notice')
      } catch {
        // The notice comes back next start.
      }
    },

    flush: (trigger) => sender.flush(trigger),
  }
}

/** Sends on `online`, when the page is hidden and every few minutes. Returns a stop function. */
export function followPageLifecycle(
  tracker: Pick<UsageTracker, 'flush'>,
  target: { window: Window; document: Document } = { window, document },
  intervalMs = SEND_INTERVAL_MS,
): () => void {
  const online = () => void tracker.flush('online')
  const visibility = () => {
    if (target.document.visibilityState === 'hidden') void tracker.flush('hidden')
  }
  target.window.addEventListener('online', online)
  target.document.addEventListener('visibilitychange', visibility)
  const interval = target.window.setInterval(() => void tracker.flush('interval'), intervalMs)
  return () => {
    target.window.removeEventListener('online', online)
    target.document.removeEventListener('visibilitychange', visibility)
    target.window.clearInterval(interval)
  }
}
