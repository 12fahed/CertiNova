import { createScanEngines } from './engine.ts'
import { createScanHandler } from './handler.ts'
import type { ScanCommand, ScanEvent } from './protocol.ts'

/** The parts of a dedicated worker's global scope this uses (the app compiles with DOM types). */
interface WorkerScope {
  postMessage(message: ScanEvent): void
  addEventListener(type: 'message', listener: (event: MessageEvent<ScanCommand>) => void): void
}

// Module worker for the all-rows scan. The page posts ScanCommands; this posts ScanEvents.
const scope = self as unknown as WorkerScope
const handler = createScanHandler({
  engine: createScanEngines(),
  post: (event) => scope.postMessage(event),
})
scope.addEventListener('message', (event) => void handler.handle(event.data))
