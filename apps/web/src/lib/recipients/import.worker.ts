import { createImportHandler } from './import-handler.ts'
import type { ImportReply, ImportRequest } from './import-protocol.ts'

interface WorkerScope {
  postMessage(message: ImportReply): void
  addEventListener(type: 'message', listener: (event: MessageEvent<ImportRequest>) => void): void
}

// Module worker that parses CSV and XLSX files. The page posts ImportRequests.
const scope = self as unknown as WorkerScope
const handler = createImportHandler()
scope.addEventListener('message', (event) => {
  void handler.handle(event.data).then((reply) => scope.postMessage(reply))
})
