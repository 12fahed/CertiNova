import type { LayoutEngine } from '@certinova/render'
import { createScanCollector, scanDesign } from './collect.ts'
import type { ScanCommand, ScanEvent, ScanRequest } from './protocol.ts'

export interface ScanHandlerOptions {
  /** The engine for a request. Hosts keep one and add the request's uploaded fonts to it. */
  engine(request: ScanRequest): Promise<LayoutEngine>
  post(event: ScanEvent): void
  /** Lets cancel messages in between slices. Default: a macrotask. */
  yieldNow?: () => Promise<void>
  now?: () => number
  /** Work time between progress events and yields. */
  sliceMs?: number
}

export interface ScanHandler {
  handle(command: ScanCommand): Promise<void>
}

const macrotask = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/**
 * Runs scans one row at a time, in slices. A new scan or a cancel stops the running one at its
 * next slice; a stopped scan posts nothing more. Same code in the worker and in the page.
 */
export function createScanHandler(options: ScanHandlerOptions): ScanHandler {
  const yieldNow = options.yieldNow ?? macrotask
  const now = options.now ?? (() => performance.now())
  const sliceMs = options.sliceMs ?? 40
  let current: number | null = null

  async function scan(request: ScanRequest): Promise<void> {
    const { id, rows, names } = request
    current = id
    const started = now()
    const engine = await options.engine(request)
    if (current !== id) return
    const design = scanDesign(request.design)
    const { system } = request
    const collector = createScanCollector(design, system)
    let sliceStart = now()
    for (const [index, values] of rows.entries()) {
      const result = await engine.layout({ design, row: values, system, sample: true })
      if (result.ok) collector.add(index, names[index] ?? '', values, result.value)
      if (now() - sliceStart >= sliceMs) {
        options.post({ type: 'progress', id, done: index + 1, total: rows.length })
        await yieldNow()
        if (current !== id) return
        sliceStart = now()
      }
    }
    current = null
    options.post({ type: 'done', id, result: collector.result(rows.length), ms: now() - started })
  }

  return {
    async handle(command) {
      if (command.type === 'cancel') {
        if (current === command.id) current = null
        return
      }
      try {
        await scan(command)
      } catch (error) {
        if (current === command.id) current = null
        const message = error instanceof Error ? error.message : String(error)
        options.post({ type: 'error', id: command.id, message })
      }
    },
  }
}
