import { numberedName } from './file-names.ts'
import { IN_MEMORY_NOTICE_ROWS } from './job.ts'

export type SinkKind = 'file' | 'memory'

export type SavedOutput =
  | { readonly kind: 'file'; readonly name: string }
  | { readonly kind: 'memory'; readonly name: string; readonly blob: Blob }
  | {
      readonly kind: 'folder'
      /** The folder, as the person picked it. */
      readonly name: string
      readonly files: number
      /** Files that got a number because their name was taken in the folder. */
      readonly renamed: number
    }

/** Where the output file goes, written front to back. */
export interface OutputSink {
  readonly kind: SinkKind
  readonly name: string
  write(bytes: Uint8Array): Promise<void>
  close(): Promise<SavedOutput>
  /** Discards what was written; deletes the partial file where the browser allows it. */
  abort(): Promise<void>
}

/** Takes each certificate as a file of its own, e.g. in a folder on disk (desktop). */
export interface FolderSink {
  readonly kind: 'folder'
  readonly name: string
  /** Writes a new file and returns its name, numbered when `name` is taken. Never replaces one. */
  add(name: string, bytes: Uint8Array): Promise<string>
  close(): Promise<SavedOutput>
  /** Removes the files this run wrote; other files in the folder stay. */
  abort(): Promise<void>
}

/** Where a run's output goes: one file (ZIP or PDF), or one file per certificate. */
export type OutputDestination = OutputSink | FolderSink

/** A folder the platform opened for writing. */
export interface FolderFiles {
  readonly name: string
  /** Creates the file. False when a file of that name is already there. */
  create(name: string, bytes: Uint8Array): Promise<boolean>
  finish(): Promise<void>
  /** Removes the files `create` made. */
  abort(): Promise<void>
}

/** Taken names get " (2)", " (3)" and so on, up to this many tries. */
const MAX_NAME_TRIES = 1000

/** A folder sink that never replaces a file: a taken name is numbered, like repeats in a run. */
export function createFolderSink(folder: FolderFiles): FolderSink {
  let files = 0
  let renamed = 0
  let open = true
  return {
    kind: 'folder',
    name: folder.name,
    async add(name, bytes) {
      if (!open) throw new Error('the output is closed')
      for (let n = 1; n <= MAX_NAME_TRIES; n++) {
        const candidate = n === 1 ? name : numberedName(name, n)
        if (await folder.create(candidate, bytes)) {
          files++
          if (n > 1) renamed++
          return candidate
        }
      }
      throw new Error(`Every name like “${name}” is taken in the folder`)
    },
    async close() {
      open = false
      await folder.finish()
      return { kind: 'folder', name: folder.name, files, renamed }
    },
    async abort() {
      if (!open) return
      open = false
      await folder.abort()
    },
  }
}

export interface OutputTarget {
  readonly name: string
  readonly mime: string
  readonly extension: 'zip' | 'pdf'
}

/** Above this many bytes buffered parts move into a Blob, which browsers can keep off the heap. */
const MEMORY_FOLD_BYTES = 16 * 1024 * 1024

/** Collects the file in memory as Blob parts, for browsers without File System Access. */
export function createMemorySink(target: OutputTarget): OutputSink {
  let folded: Blob[] = []
  let parts: Uint8Array<ArrayBuffer>[] = []
  let buffered = 0
  let open = true
  const assertOpen = () => {
    if (!open) throw new Error('the output is closed')
  }
  return {
    kind: 'memory',
    name: target.name,
    async write(bytes) {
      assertOpen()
      parts.push(bytes as Uint8Array<ArrayBuffer>)
      buffered += bytes.byteLength
      if (buffered >= MEMORY_FOLD_BYTES) {
        folded.push(new Blob(parts))
        parts = []
        buffered = 0
      }
    },
    async close() {
      assertOpen()
      open = false
      const blob = new Blob([...folded, ...parts], { type: target.mime })
      folded = []
      parts = []
      return { kind: 'memory', name: target.name, blob }
    },
    async abort() {
      open = false
      folded = []
      parts = []
    },
  }
}

interface WritableFile {
  write(data: Uint8Array): Promise<void>
  close(): Promise<void>
  abort(): Promise<void>
}

interface SaveFileHandle {
  readonly name: string
  createWritable(): Promise<WritableFile>
  /** Chromium only. */
  remove?(): Promise<void>
}

type SaveFilePicker = (options: {
  suggestedName: string
  types: { description: string; accept: Record<string, string[]> }[]
}) => Promise<SaveFileHandle>

function savePicker(): SaveFilePicker | null {
  const picker = (globalThis as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker
  return typeof picker === 'function' ? picker.bind(globalThis) : null
}

/** Chromium browsers can stream the output to a file the person picks. */
export function supportsFileSink(): boolean {
  return savePicker() !== null
}

export function expectedSinkKind(): SinkKind {
  return supportsFileSink() ? 'file' : 'memory'
}

/** True when the export is built in memory and is large enough to warn about. */
export function inMemoryExportNotice(rowCount: number, sinkKind: SinkKind): boolean {
  return sinkKind === 'memory' && rowCount > IN_MEMORY_NOTICE_ROWS
}

/**
 * Asks where to save and streams there. Call it from the click handler: browsers open the
 * dialog only during a user gesture. Null when the person closes the dialog.
 */
export async function openFileSink(target: OutputTarget): Promise<OutputSink | null> {
  const picker = savePicker()
  if (!picker) throw new Error('File System Access is not available')
  let handle: SaveFileHandle
  try {
    handle = await picker({
      suggestedName: target.name,
      types: [
        {
          description: target.extension === 'zip' ? 'ZIP archive' : 'PDF document',
          accept: { [target.mime]: [`.${target.extension}`] },
        },
      ],
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null
    throw error
  }
  const writable = await handle.createWritable()
  let open = true
  return {
    kind: 'file',
    name: handle.name,
    write: (bytes) => writable.write(bytes),
    async close() {
      open = false
      await writable.close()
      return { kind: 'file', name: handle.name }
    },
    async abort() {
      if (!open) return
      open = false
      await settle(() => writable.abort())
      // Chromium can delete the file; elsewhere an empty file may stay behind.
      await settle(() => handle.remove?.())
    },
  }
}

/** A file sink where supported, else memory. Null when the person cancels the dialog. */
export async function chooseOutputSink(target: OutputTarget): Promise<OutputSink | null> {
  return supportsFileSink() ? openFileSink(target) : createMemorySink(target)
}

async function settle(run: () => Promise<void> | undefined): Promise<void> {
  try {
    await run()
  } catch {
    // Best effort: the output is discarded either way.
  }
}
