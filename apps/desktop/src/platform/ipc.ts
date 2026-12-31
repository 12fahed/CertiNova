import type { TauriInvoke } from '@certinova/storage/tauri'

export type Invoke = TauriInvoke

/** What the file and folder dialogs answer: an open output, or null when closed. */
export interface Picked {
  readonly id: number
  /** The file name, or the folder's path. */
  readonly name: string
}

const encoder = new TextEncoder()

/** `[u32 id][bytes]`, little endian: the body of the write commands (src-tauri/src/files.rs). */
export function frame(id: number, bytes: Uint8Array, name?: string): Uint8Array {
  const label = name === undefined ? null : encoder.encode(name)
  const head = 4 + (label ? 4 + label.length : 0)
  const out = new Uint8Array(head + bytes.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, id, true)
  if (label) {
    view.setUint32(4, label.length, true)
    out.set(label, 8)
  }
  out.set(bytes, head)
  return out
}

/** Raw answers arrive as an ArrayBuffer. */
export function bytesOf(answer: unknown): Uint8Array {
  if (answer instanceof ArrayBuffer) return new Uint8Array(answer)
  if (answer instanceof Uint8Array) return answer
  throw new Error('Expected bytes from the app')
}

/** The message of a command's rejection (`{ code, message }`) or any error. */
export function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' ? message : String(error)
}
