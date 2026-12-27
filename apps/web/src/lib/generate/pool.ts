import { GenerateError } from './errors.ts'
import type { ThreadHandler } from './handler.ts'
import {
  isStateless,
  type ThreadCommand,
  type ThreadCommandType,
  type ThreadContext,
  type ThreadMessage,
  type ThreadReplies,
  type ThreadResponse,
} from './protocol.ts'

/** The thread broke: its worker failed to load or crashed. */
export class ThreadFailure extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ThreadFailure'
  }
}

/** One drawing thread: a module worker, or the page itself. */
export interface ThreadPort {
  request<K extends ThreadCommandType>(command: ThreadCommand<K>): Promise<ThreadReplies[K]>
  /** Set by the pool. */
  onFailure: ((reason: string) => void) | null
  dispose(): void
}

export interface ThreadPool {
  /** Threads alive. */
  readonly size: number
  /** True when the workers failed and the page draws. */
  readonly fellBack: boolean
  /** Runs on the least busy thread, or on `thread` (from `pick`) for stateful commands. */
  run<K extends ThreadCommandType>(
    command: ThreadCommand<K>,
    options?: { readonly thread?: number },
  ): Promise<ThreadReplies[K]>
  /** The least busy thread, to pin a combined PDF part to. */
  pick(): number
  dispose(): void
}

export interface ThreadPoolOptions {
  readonly size: number
  readonly open: () => ThreadPort
  /** Used once, when no worker is left. */
  readonly fallback?: () => ThreadPort
  readonly context: ThreadContext
  readonly log?: (message: string, error?: unknown) => void
}

/** clamp(cores − 1, 1, 4): one core stays with the page. */
export function threadCount(cores = globalThis.navigator?.hardwareConcurrency ?? 2): number {
  return Math.min(4, Math.max(1, Math.floor(cores) - 1))
}

interface Slot {
  readonly port: ThreadPort
  busy: number
  alive: boolean
}

/** Starts `size` threads and loads the job into each. Workers that fail are dropped. */
export async function createThreadPool(options: ThreadPoolOptions): Promise<ThreadPool> {
  const log = options.log ?? ((message, error) => console.warn(message, error))
  const slots: Slot[] = []
  let fellBack = false
  let disposed = false

  async function start(open: () => ThreadPort): Promise<Slot> {
    const port = open()
    const slot: Slot = { port, busy: 0, alive: true }
    port.onFailure = () => {
      slot.alive = false
      port.dispose()
    }
    try {
      await port.request({ type: 'init', context: options.context })
    } catch (error) {
      slot.alive = false
      port.dispose()
      throw error
    }
    return slot
  }

  async function fallBack(reason: unknown): Promise<Slot> {
    if (!options.fallback || fellBack) {
      throw new GenerateError('thread_failed', `Drawing stopped: ${message(reason)}`)
    }
    fellBack = true
    log('Drawing workers unavailable, drawing on the page', reason)
    const slot = await start(options.fallback)
    slots.push(slot)
    return slot
  }

  const started = await Promise.allSettled(
    Array.from({ length: Math.max(1, options.size) }, () => start(options.open)),
  )
  for (const result of started) if (result.status === 'fulfilled') slots.push(result.value)
  if (slots.length === 0) {
    await fallBack(started.find((result) => result.status === 'rejected')?.reason)
  }

  const alive = () => slots.filter((slot) => slot.alive)
  function leastBusy(): Slot | undefined {
    return alive().reduce<Slot | undefined>(
      (best, slot) => (!best || slot.busy < best.busy ? slot : best),
      undefined,
    )
  }

  async function run<K extends ThreadCommandType>(
    command: ThreadCommand<K>,
    thread?: number,
  ): Promise<ThreadReplies[K]> {
    if (disposed) throw new ThreadFailure('the pool was closed')
    const slot =
      thread === undefined ? (leastBusy() ?? (await fallBack('no thread left'))) : slots[thread]
    if (!slot?.alive) throw new ThreadFailure('the thread stopped')
    slot.busy++
    try {
      return await slot.port.request(command)
    } catch (error) {
      if (!(error instanceof ThreadFailure) || disposed) throw error
      if (slot.alive) {
        slot.alive = false
        slot.port.dispose()
      }
      if (!isStateless(command.type)) throw error
      return run(command)
    } finally {
      slot.busy--
    }
  }

  return {
    get size() {
      return alive().length
    },
    get fellBack() {
      return fellBack
    },
    run: (command, runOptions) => run(command, runOptions?.thread),
    pick() {
      const slot = leastBusy()
      if (!slot) throw new ThreadFailure('no thread left')
      return slots.indexOf(slot)
    },
    dispose() {
      disposed = true
      for (const slot of slots) {
        slot.alive = false
        slot.port.dispose()
      }
    },
  }
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason ?? 'unknown error')
}

/** A port that answers in this thread, through the same handler a worker runs. */
export function handlerPort(handler: ThreadHandler): ThreadPort {
  let nextId = 1
  let disposed = false
  return {
    onFailure: null,
    async request<K extends ThreadCommandType>(command: ThreadCommand<K>) {
      if (disposed) throw new ThreadFailure('the thread was closed')
      const { response } = await handler.handle({ id: nextId++, command } as ThreadMessage)
      if (disposed) throw new ThreadFailure('the thread was closed')
      return unwrap<K>(response)
    },
    dispose() {
      disposed = true
    },
  }
}

function unwrap<K extends ThreadCommandType>(response: ThreadResponse): ThreadReplies[K] {
  if (!response.ok) throw new Error(response.message)
  return response.reply as ThreadReplies[K]
}

/** A port to a module worker. Stray messages without a known ID (pdf.js posts one) are ignored. */
export function workerPort(worker: Worker): ThreadPort {
  let nextId = 1
  const pending = new Map<
    number,
    { resolve: (r: ThreadResponse) => void; reject: (e: Error) => void }
  >()
  let broken: ThreadFailure | null = null

  const port: ThreadPort = {
    onFailure: null,
    request<K extends ThreadCommandType>(command: ThreadCommand<K>) {
      if (broken) return Promise.reject(broken)
      const id = nextId++
      return new Promise<ThreadResponse>((resolve, reject) => {
        pending.set(id, { resolve, reject })
        worker.postMessage({ id, command } as ThreadMessage)
      }).then((response) => unwrap<K>(response))
    },
    dispose() {
      fail('the thread was closed', false)
      worker.terminate()
    },
  }

  function fail(reason: string, notify = true): void {
    if (broken) return
    broken = new ThreadFailure(reason)
    for (const entry of pending.values()) entry.reject(broken)
    pending.clear()
    if (notify) port.onFailure?.(reason)
  }

  worker.addEventListener('message', (event: MessageEvent<ThreadResponse>) => {
    const id = (event.data as { id?: unknown } | null)?.id
    if (typeof id !== 'number') return
    const entry = pending.get(id)
    pending.delete(id)
    entry?.resolve(event.data)
  })
  worker.addEventListener('error', (event) => {
    event.preventDefault()
    fail(event.message || 'the drawing worker did not start')
  })
  worker.addEventListener('messageerror', () => fail('a message could not be read'))
  return port
}
