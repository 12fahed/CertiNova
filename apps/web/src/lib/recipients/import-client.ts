import { createImportHandler } from './import-handler.ts'
import type { ImportReply, ImportRequest } from './import-protocol.ts'
import { ImportError, type HeaderOption, type ImportResult } from './table.ts'
import type { SheetInfo } from './xlsx.ts'

/** Where parsing runs: the import worker, or the page. */
export interface ImportPort {
  post(request: ImportRequest): void
  onReply: ((reply: ImportReply) => void) | null
  /** The worker failed to start or crashed. */
  onFailure: ((reason: string) => void) | null
  dispose(): void
}

export interface OpenedWorkbook {
  readonly sheets: readonly SheetInfo[]
  readonly defaultSheet: string
}

/** Parses files off the main thread. */
export interface ImportClient {
  csv(
    bytes: Uint8Array,
    options?: { fileName?: string; hasHeader?: HeaderOption },
  ): Promise<ImportResult>
  workbook(bytes: Uint8Array, options?: { fileName?: string }): Promise<OpenedWorkbook>
  /** A sheet of the last opened workbook. */
  sheet(name: string, options?: { hasHeader?: HeaderOption }): Promise<ImportResult>
  /** True when the page parses because the worker could not start. */
  readonly onPage: boolean
  dispose(): void
}

type Body =
  | Omit<Extract<ImportRequest, { type: 'csv' }>, 'id'>
  | Omit<Extract<ImportRequest, { type: 'xlsx' }>, 'id'>
  | Omit<Extract<ImportRequest, { type: 'sheet' }>, 'id'>

interface Pending {
  readonly request: ImportRequest
  readonly resolve: (reply: ImportReply) => void
}

export function workerImportPort(): ImportPort {
  const worker = new Worker(new URL('./import.worker.ts', import.meta.url), {
    type: 'module',
    name: 'certinova-import',
  })
  const port: ImportPort = {
    post: (request) => worker.postMessage(request),
    onReply: null,
    onFailure: null,
    dispose: () => worker.terminate(),
  }
  worker.addEventListener('message', (event: MessageEvent<ImportReply>) =>
    port.onReply?.(event.data),
  )
  worker.addEventListener('error', (event) => {
    event.preventDefault()
    port.onFailure?.(event.message || 'the import worker did not start')
  })
  return port
}

export function pageImportPort(): ImportPort {
  const handler = createImportHandler()
  let disposed = false
  const port: ImportPort = {
    post(request) {
      void handler.handle(request).then((reply) => {
        if (!disposed) port.onReply?.(reply)
      })
    },
    onReply: null,
    onFailure: null,
    dispose() {
      disposed = true
    },
  }
  return port
}

const canUseWorker = (): boolean => typeof Worker !== 'undefined'

/**
 * Sends parse requests to `open()` (the worker). When it cannot start or breaks, moves to
 * `fallback` once, opens the last workbook there again and resends what was pending.
 */
export function createImportClient(
  open: () => ImportPort = workerImportPort,
  fallback: () => ImportPort = pageImportPort,
): ImportClient {
  let nextId = 1
  let port: ImportPort | null = null
  let onPage = false
  const pending = new Map<number, Pending>()
  let lastWorkbook: ImportRequest | null = null

  function attach(next: ImportPort): ImportPort {
    next.onReply = (reply) => {
      const entry = pending.get(reply.id)
      if (!entry) return
      pending.delete(reply.id)
      entry.resolve(reply)
    }
    next.onFailure = (reason) => fail(next, reason)
    return next
  }

  function moveToPage(): ImportPort {
    onPage = true
    port = attach(fallback())
    return port
  }

  function connect(): ImportPort {
    if (port) return port
    if (!canUseWorker()) return moveToPage()
    try {
      port = attach(open())
    } catch (error) {
      console.warn('Import worker unavailable, parsing on the page', error)
      return moveToPage()
    }
    return port
  }

  function fail(broken: ImportPort, reason: string): void {
    if (broken !== port) return
    broken.dispose()
    port = null
    if (onPage) {
      for (const [id, entry] of pending) {
        pending.delete(id)
        entry.resolve({ id, ok: false, code: null, message: reason })
      }
      return
    }
    console.warn(`Import worker failed (${reason}), parsing on the page`)
    const next = moveToPage()
    const resend = [...pending.values()].map((entry) => entry.request)
    if (lastWorkbook && !resend.some((request) => request.id === lastWorkbook!.id)) {
      // Opens the workbook again on the page for the sheet reads that follow.
      next.post({ ...lastWorkbook, id: nextId++ })
    }
    for (const request of resend) next.post(request)
  }

  async function send(body: Body): Promise<ImportReply> {
    const request = { ...body, id: nextId++ } as ImportRequest
    if (request.type === 'xlsx') lastWorkbook = request
    const reply = await new Promise<ImportReply>((resolve) => {
      pending.set(request.id, { request, resolve })
      connect().post(request)
    })
    if (!reply.ok) throw new ImportError(reply.code ?? 'unreadable', reply.message)
    return reply
  }

  const table = (reply: ImportReply): ImportResult => {
    if (!reply.ok || reply.kind !== 'table') throw new ImportError('unreadable', 'Unexpected reply')
    return reply.result
  }

  return {
    async csv(bytes, options = {}) {
      return table(await send({ type: 'csv', bytes, ...options }))
    },
    async workbook(bytes, options = {}) {
      const reply = await send({ type: 'xlsx', bytes, ...options })
      if (!reply.ok || reply.kind !== 'workbook') {
        throw new ImportError('unreadable', 'Unexpected reply')
      }
      return { sheets: reply.sheets, defaultSheet: reply.defaultSheet }
    },
    async sheet(name, options = {}) {
      return table(await send({ type: 'sheet', sheet: name, ...options }))
    },
    get onPage() {
      return onPage
    },
    dispose() {
      port?.dispose()
      port = null
      for (const [id, entry] of pending) {
        entry.resolve({ id, ok: false, code: null, message: 'Cancelled' })
      }
      pending.clear()
    },
  }
}
