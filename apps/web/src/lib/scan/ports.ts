import type { ScanPort } from './client.ts'
import { createScanEngines } from './engine.ts'
import { createScanHandler } from './handler.ts'
import type { ScanCommand, ScanEvent } from './protocol.ts'

/** Scans in a module worker with its own HarfBuzz and fonts. */
export function workerScanPort(): ScanPort {
  const worker = new Worker(new URL('./scan.worker.ts', import.meta.url), {
    type: 'module',
    name: 'certinova-scan',
  })
  const port: ScanPort = {
    post: (command) => worker.postMessage(command),
    onEvent: null,
    onFailure: null,
    dispose: () => worker.terminate(),
  }
  worker.addEventListener('message', (event: MessageEvent<ScanEvent>) => port.onEvent?.(event.data))
  worker.addEventListener('error', (event) => {
    event.preventDefault()
    port.onFailure?.(event.message || 'the scan worker did not start')
  })
  return port
}

/** Yields to the page between slices, in idle time when the browser has it. */
function idle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve())
    else setTimeout(resolve, 0)
  })
}

/** Fallback: the same scan on the page, in short slices. */
export function pageScanPort(): ScanPort {
  let disposed = false
  const port: ScanPort = {
    post(command: ScanCommand) {
      void handler.handle(command)
    },
    onEvent: null,
    onFailure: null,
    dispose() {
      disposed = true
    },
  }
  const handler = createScanHandler({
    engine: createScanEngines(),
    post: (event) => {
      if (!disposed) port.onEvent?.(event)
    },
    yieldNow: idle,
    sliceMs: 12,
  })
  return port
}
