import { createWebFontSource } from '@certinova/fonts'
import { createThreadHandler } from './handler.ts'
import type { ThreadMessage, ThreadResponse } from './protocol.ts'
import { createThreadRenderer } from './renderer.ts'

/** The parts of a dedicated worker's global scope this uses (the app compiles with DOM types). */
interface WorkerScope {
  postMessage(message: ThreadResponse, transfer: Transferable[]): void
  addEventListener(type: 'message', listener: (event: MessageEvent<ThreadMessage>) => void): void
}

// Module worker that draws certificates. The page posts ThreadMessages; this answers each one.
const scope = self as unknown as WorkerScope
const handler = createThreadHandler(createThreadRenderer({ fonts: createWebFontSource() }))
scope.addEventListener('message', (event) => {
  // pdf.js inside a worker may post a stray { action: 'ready' } to this scope; ignore non-commands.
  if (typeof event.data?.id !== 'number') return
  void handler.handle(event.data).then(({ response, transfer }) => {
    scope.postMessage(response, transfer)
  })
})
