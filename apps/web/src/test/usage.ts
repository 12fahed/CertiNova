import type { UsageEvent } from '@certinova/directory-client'
import type { Timers } from '@/lib/usage/sender.ts'
import type { SendOutcome, UsageTransport } from '@/lib/usage/transport.ts'

/** Timers that run only when the test says so. */
export function manualTimers() {
  let next = 1
  const pending = new Map<number, { callback: () => void; ms: number }>()
  const timers: Timers = {
    set(callback, ms) {
      const id = next++
      pending.set(id, { callback, ms })
      return id
    },
    clear(handle) {
      pending.delete(handle as number)
    },
  }
  return {
    timers,
    delays: () => [...pending.values()].map((timer) => timer.ms),
    /** Runs every pending timer once. */
    runAll() {
      const due = [...pending.values()]
      pending.clear()
      for (const timer of due) timer.callback()
    },
  }
}

/** Records sent batches; answers with `respond`, by default accepting every event. */
export function recordingTransport(
  respond: (events: readonly UsageEvent[]) => SendOutcome = (events) => ({
    kind: 'sent',
    results: events.map(() => ({ status: 'accepted' as const })),
  }),
) {
  const batches: { events: readonly UsageEvent[]; keepalive: boolean }[] = []
  const transport: UsageTransport & { respond: typeof respond } = {
    respond,
    async send(events, { keepalive }) {
      batches.push({ events, keepalive })
      return transport.respond(events)
    },
  }
  return { transport, batches }
}
