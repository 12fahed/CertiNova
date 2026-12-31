import type { FileSaver } from '@/composables/useFileSaver.ts'
import {
  createFolderSink,
  type FolderSink,
  type OutputSink,
  type OutputTarget,
} from '@/lib/generate/index.ts'
import { frame, messageOf, type Invoke, type Picked } from './ipc.ts'

/** Blobs are read and sent in slices of this size, so a large backup never sits in one buffer. */
const SLICE_BYTES = 8 * 1024 * 1024

const FILTERS: Readonly<Record<string, { name: string; extensions: string[] }>> = {
  zip: { name: 'ZIP archive', extensions: ['zip'] },
  pdf: { name: 'PDF document', extensions: ['pdf'] },
  png: { name: 'PNG image', extensions: ['png'] },
  csv: { name: 'CSV file', extensions: ['csv'] },
  certinova: { name: 'CertiNova backup', extensions: ['certinova'] },
}

function filterFor(name: string) {
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase()
  return (extension && FILTERS[extension]) || null
}

/** Rejections become Errors with the app's message. */
async function call<T>(invoke: Invoke, ...args: Parameters<Invoke>): Promise<T> {
  try {
    return (await invoke(...args)) as T
  } catch (error) {
    throw new Error(messageOf(error), { cause: error })
  }
}

/** A file picked in the save dialog, written front to back as a stream. */
export async function openSaveSink(invoke: Invoke, name: string): Promise<OutputSink | null> {
  const picked = await call<Picked | null>(invoke, 'save_file_begin', {
    name,
    filter: filterFor(name),
  })
  if (!picked) return null
  let open = true
  // One write in flight, so the chunks reach the file in order.
  let tail: Promise<unknown> = Promise.resolve()
  return {
    kind: 'file',
    name: picked.name,
    write(bytes) {
      const written = tail.then(() =>
        call<void>(invoke, 'save_file_write', frame(picked.id, bytes)),
      )
      tail = written.catch(() => undefined)
      return written
    },
    async close() {
      open = false
      await tail
      await call<void>(invoke, 'save_file_finish', { id: picked.id })
      return { kind: 'file', name: picked.name }
    },
    async abort() {
      if (!open) return
      open = false
      await tail
      await invoke('save_file_abort', { id: picked.id }).catch(() => undefined)
    },
  }
}

/** The ZIP or combined PDF of a run, saved where the person picks. */
export function chooseSaveSink(invoke: Invoke) {
  return (target: OutputTarget) => openSaveSink(invoke, target.name)
}

/** One file per certificate, into a folder picked in the folder dialog. */
export function chooseFolder(invoke: Invoke) {
  return async (projectTitle: string): Promise<FolderSink | null> => {
    const picked = await call<Picked | null>(invoke, 'folder_pick', {
      title: `Choose a folder for “${projectTitle}”`,
    })
    if (!picked) return null
    return createFolderSink({
      name: picked.name,
      create: (name, bytes) => call<boolean>(invoke, 'folder_write', frame(picked.id, bytes, name)),
      finish: () => call<void>(invoke, 'folder_finish', { id: picked.id }),
      abort: () => call<void>(invoke, 'folder_abort', { id: picked.id }),
    })
  }
}

/** Saves a Blob through the save dialog. Null when the person closes the dialog. */
export function blobSaver(invoke: Invoke): FileSaver {
  return async (blob, name) => {
    const sink = await openSaveSink(invoke, name)
    if (!sink) return null
    try {
      for (let at = 0; at < blob.size; at += SLICE_BYTES) {
        await sink.write(new Uint8Array(await blob.slice(at, at + SLICE_BYTES).arrayBuffer()))
      }
      return (await sink.close()).name
    } catch (error) {
      await sink.abort()
      throw error
    }
  }
}

/** The Issue screen's downloads (test exports, CSV): the save dialog, errors to the console. */
export function downloader(invoke: Invoke) {
  const save = blobSaver(invoke)
  return (blob: Blob, name: string): void => {
    save(blob, name).catch((error: unknown) => console.error('Saving failed', error))
  }
}
