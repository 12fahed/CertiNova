import type { ThreadRenderer } from './renderer.ts'
import type { ThreadCommand, ThreadMessage, ThreadReplies, ThreadResponse } from './protocol.ts'

export interface HandledResponse {
  readonly response: ThreadResponse
  /** Buffers to transfer with the response instead of copying them. */
  readonly transfer: ArrayBuffer[]
}

export interface ThreadHandler {
  handle(message: ThreadMessage): Promise<HandledResponse>
}

/** Runs commands one at a time, in arrival order: the same code in workers and on the page. */
export function createThreadHandler(renderer: ThreadRenderer): ThreadHandler {
  let queue: Promise<unknown> = Promise.resolve()

  async function run(command: ThreadCommand): Promise<ThreadReplies[ThreadCommand['type']]> {
    switch (command.type) {
      case 'init':
        await renderer.init(command.context)
        return { ready: true }
      case 'render':
        return renderer.render(command.rows, command.assets)
      case 'layout':
        return renderer.layout(command.rows)
      case 'part-add':
        return renderer.addPages(command.part, command.pages, command.assets)
      case 'part-save':
        return renderer.savePart(command.part)
    }
  }

  return {
    handle({ id, command }) {
      const task = queue.then(async (): Promise<HandledResponse> => {
        try {
          const reply = await run(command)
          return { response: { id, ok: true, reply }, transfer: transferables(reply) }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return { response: { id, ok: false, message }, transfer: [] }
        }
      })
      queue = task
      return task
    },
  }
}

// File bytes go back without a copy. Only whole, unshared buffers can move.
function transferables(reply: ThreadReplies[ThreadCommand['type']]): ArrayBuffer[] {
  const out: ArrayBuffer[] = []
  const add = (bytes: Uint8Array | null) => {
    const { buffer } = bytes ?? {}
    if (
      bytes &&
      buffer instanceof ArrayBuffer &&
      bytes.byteOffset === 0 &&
      bytes.byteLength === buffer.byteLength &&
      !out.includes(buffer)
    ) {
      out.push(buffer)
    }
  }
  if ('files' in reply) for (const file of reply.files) if ('value' in file) add(file.value)
  if ('bytes' in reply) add(reply.bytes)
  return out
}
