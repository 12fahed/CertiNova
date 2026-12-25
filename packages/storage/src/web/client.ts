import { DATA_SOURCE_METHODS, type DataSource, type ServiceManifest } from '../data-source.ts'
import { StorageError } from '../errors.ts'
import { LOCAL_SERVICE_METHODS, type LocalServices } from '../local/manifest.ts'
import type { FromWorker, ToWorker } from './protocol.ts'

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void }
type Waiter = { receive: (message: FromWorker) => void; reject: (error: Error) => void }

/** Main-thread side of the worker: one request, one reply, matched by id. */
export class WorkerClient {
  readonly data: DataSource
  readonly local: LocalServices
  readonly #worker: Worker
  readonly #pending = new Map<number, Pending>()
  readonly #waiters = new Set<Waiter>()
  #nextId = 1
  #closedWith: StorageError | null = null

  constructor(worker: Worker) {
    this.#worker = worker
    worker.addEventListener('message', (event: MessageEvent<FromWorker>) =>
      this.#receive(event.data),
    )
    worker.addEventListener('error', (event) => {
      event.preventDefault()
      this.fail(new StorageError('internal', event.message || 'Database worker failed'))
    })
    this.data = proxy(DATA_SOURCE_METHODS, 'data', this) as unknown as DataSource
    this.local = proxy(LOCAL_SERVICE_METHODS, 'local', this) as unknown as LocalServices
  }

  /** Waits for the next message that `pick` accepts. Rejects if the worker fails first. */
  next<T>(pick: (message: FromWorker) => T | undefined, timeoutMs: number | null): Promise<T> {
    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        reject: (error) => {
          if (timer !== undefined) clearTimeout(timer)
          this.#waiters.delete(waiter)
          reject(error)
        },
        receive: (message) => {
          const value = pick(message)
          if (value === undefined) return
          if (timer !== undefined) clearTimeout(timer)
          this.#waiters.delete(waiter)
          resolve(value)
        },
      }
      const timer =
        timeoutMs === null
          ? undefined
          : setTimeout(() => waiter.reject(new Error('Database worker did not answer')), timeoutMs)
      if (this.#closedWith) waiter.reject(this.#closedWith)
      else this.#waiters.add(waiter)
    })
  }

  send(message: ToWorker): void {
    this.#worker.postMessage(message)
  }

  call(path: readonly [string, string, string], args: unknown[]): Promise<unknown> {
    if (this.#closedWith) return Promise.reject(this.#closedWith)
    const id = this.#nextId++
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject })
      try {
        this.send({ type: 'call', id, path, args })
      } catch (error) {
        this.#pending.delete(id)
        // Usually a Vue reactive proxy: pass toRaw(value) or a plain copy.
        reject(
          new StorageError('invalid', `Arguments cannot be sent to the worker: ${String(error)}`),
        )
      }
    })
  }

  /** Rejects every waiting and future call, then ends the worker. */
  fail(error: StorageError): void {
    if (this.#closedWith) return
    this.#closedWith = error
    for (const pending of this.#pending.values()) pending.reject(error)
    this.#pending.clear()
    for (const waiter of [...this.#waiters]) waiter.reject(error)
    this.#worker.terminate()
  }

  #receive(message: FromWorker): void {
    if (message.type === 'result') {
      const pending = this.#pending.get(message.id)
      if (!pending) return
      this.#pending.delete(message.id)
      if (message.ok) pending.resolve(message.value)
      else pending.reject(new StorageError(message.error.code, message.error.message))
      return
    }
    for (const waiter of [...this.#waiters]) waiter.receive(message)
  }
}

function proxy(
  manifest: ServiceManifest,
  root: string,
  client: WorkerClient,
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {}
  for (const [group, methods] of Object.entries(manifest)) {
    const target: Record<string, unknown> = {}
    for (const method of methods) {
      target[method] = (...args: unknown[]) => client.call([root, group, method], args)
    }
    out[group] = Object.freeze(target)
  }
  return Object.freeze(out)
}
