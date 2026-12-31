import type { Scene } from '@certinova/render'
import type { RowFailure } from './errors.ts'
import { PART_PAGES, type OutputFormat } from './job.ts'
import type { ThreadPool } from './pool.ts'
import type { AssetData, RowResult, RowTask } from './protocol.ts'
import type { FolderSink, OutputDestination, OutputSink, OutputTarget } from './sinks.ts'
import { ZipStreamWriter } from './zip.ts'
import { sanitizeFileName } from './file-names.ts'

/** Rows of one chunk, ready for a thread. Chunks never cross a combined PDF part. */
export interface WriterChunk {
  readonly part: number
  /** The chunk ends its part: the part is saved after it. */
  readonly endsPart: boolean
  readonly rows: readonly (RowTask & { readonly fileName: string })[]
  /** Photo bytes the rows use. */
  readonly assets: Record<string, AssetData>
}

/** `fileName` is set when the folder gave the file another name than planned. */
export type RowWrite = RowResult<{ readonly page?: number; readonly fileName?: string }>

export interface Committed {
  /** Settles when the rows are in the output (or failed), in chunk order. */
  readonly done: Promise<RowWrite[]>
}

/**
 * One output format. `render` runs chunks in parallel on the pool; `commit` is called in chunk
 * order and puts the results into the output.
 */
export interface FormatWriter<R = unknown> {
  readonly target: OutputTarget
  render(chunk: WriterChunk): Promise<R>
  commit(chunk: WriterChunk, rendered: R): Promise<Committed>
  /** The file name rows of `part` go into (combined PDF), or null when each row has its own. */
  partName(part: number): string | null
  finish(): Promise<void>
}

export interface WriterOptions<S extends OutputDestination = OutputDestination> {
  readonly format: OutputFormat
  readonly pool: ThreadPool
  readonly sink: S
  readonly projectTitle: string
  readonly rowCount: number
  /** ZIP entry dates. */
  readonly mtime: Date
}

/** Output name and type for a job: ZIP for files and multi-part PDFs, else one PDF. */
export function outputTarget(format: OutputFormat, projectTitle: string, rowCount: number) {
  const single = format.type === 'pdf-combined' && rowCount <= PART_PAGES
  const extension = single ? 'pdf' : 'zip'
  const name = sanitizeFileName(projectTitle, extension) || `Certificates.${extension}`
  return {
    name,
    extension,
    mime: single ? 'application/pdf' : 'application/zip',
  } satisfies OutputTarget
}

/** A folder destination takes each row's file on its own; others get one ZIP or PDF. */
export function createFormatWriter(options: WriterOptions): FormatWriter {
  const { sink } = options
  if (sink.kind === 'folder') {
    if (options.format.type === 'pdf-combined') {
      throw new Error('A combined PDF is one file, not a folder of files')
    }
    return filesFolderWriter({ ...options, sink })
  }
  return options.format.type === 'pdf-combined'
    ? combinedPdfWriter({ ...options, sink })
    : filesZipWriter({ ...options, sink })
}

function fail(index: number, failure: RowFailure): RowWrite {
  return { index, failure }
}

async function renderFiles(pool: ThreadPool, chunk: WriterChunk) {
  const rows = chunk.rows.map(({ fileName: _, ...task }) => task)
  return (await pool.run({ type: 'render', rows, assets: chunk.assets })).files
}

/** One PDF or PNG per row, written into the folder in row order. */
function filesFolderWriter(
  options: WriterOptions<FolderSink>,
): FormatWriter<RowResult<Uint8Array>[]> {
  const { pool, sink } = options
  return {
    target: outputTarget(options.format, options.projectTitle, options.rowCount),
    render: (chunk) => renderFiles(pool, chunk),
    async commit(chunk, files) {
      const names = new Map(chunk.rows.map((row) => [row.index, row.fileName]))
      const out: RowWrite[] = []
      for (const file of files) {
        if ('failure' in file) {
          out.push(fail(file.index, file.failure))
          continue
        }
        const planned = names.get(file.index)!
        const written = await sink.add(planned, file.value)
        out.push({ index: file.index, value: written === planned ? {} : { fileName: written } })
      }
      return { done: Promise.resolve(out) }
    },
    partName: () => null,
    finish: async () => undefined,
  }
}

/** One PDF or PNG per row, streamed into a ZIP in row order. */
function filesZipWriter(options: WriterOptions<OutputSink>): FormatWriter<RowResult<Uint8Array>[]> {
  const { pool, sink } = options
  const zip = new ZipStreamWriter(sink, options.mtime)
  return {
    target: outputTarget(options.format, options.projectTitle, options.rowCount),
    render: (chunk) => renderFiles(pool, chunk),
    async commit(chunk, files) {
      const names = new Map(chunk.rows.map((row) => [row.index, row.fileName]))
      const out: RowWrite[] = []
      for (const file of files) {
        if ('failure' in file) {
          out.push(fail(file.index, file.failure))
          continue
        }
        await zip.add(names.get(file.index)!, file.value)
        out.push({ index: file.index, value: {} })
      }
      return { done: Promise.resolve(out) }
    },
    partName: () => null,
    finish: () => zip.finish(),
  }
}

/**
 * Threads lay out pages in parallel; each part is assembled in order by one thread (pinned when
 * the part starts), so fonts and images are embedded once per part. Parts can overlap on
 * different threads. One part is written as the PDF itself, several as a ZIP of parts.
 */
function combinedPdfWriter(options: WriterOptions<OutputSink>): FormatWriter<RowResult<Scene>[]> {
  const { pool, sink, projectTitle } = options
  const parts = Math.max(1, Math.ceil(options.rowCount / PART_PAGES))
  const zip = parts > 1 ? new ZipStreamWriter(sink, options.mtime) : null
  const owners = new Map<number, number>()
  const pages = new Map<number, number>()
  const order = new Map<number, Promise<unknown>>()
  let output: Promise<void> = Promise.resolve()

  const partName = (part: number) =>
    parts === 1
      ? outputTarget(options.format, projectTitle, options.rowCount).name
      : sanitizeFileName(`${projectTitle} - part ${part + 1} of ${parts}`, 'pdf') ||
        `Certificates - part ${part + 1} of ${parts}.pdf`

  return {
    target: outputTarget(options.format, projectTitle, options.rowCount),
    async render(chunk) {
      const rows = chunk.rows.map(({ fileName: _, ...task }) => task)
      return (await pool.run({ type: 'layout', rows })).scenes
    },
    async commit(chunk, scenes) {
      const { part } = chunk
      let thread = owners.get(part)
      if (thread === undefined) {
        thread = pool.pick()
        owners.set(part, thread)
      }
      const laidOut = scenes.flatMap((scene) => ('value' in scene ? [scene] : []))
      // Messages to one thread keep their order, so the save can be sent right behind the add.
      const added = pool.run(
        {
          type: 'part-add',
          part,
          pages: laidOut.map(({ index, value }) => ({ index, scene: value })),
          assets: chunk.assets,
        },
        { thread },
      )
      added.catch(() => undefined)
      const numbered = (order.get(part) ?? Promise.resolve())
        .then(() => added)
        .then(({ pages: results }) => {
          const byIndex = new Map(results.map((result) => [result.index, result]))
          return scenes.map((scene): RowWrite => {
            if ('failure' in scene) return fail(scene.index, scene.failure)
            const result = byIndex.get(scene.index)
            if (!result || 'failure' in result) {
              return fail(scene.index, result?.failure ?? { code: 'page_missing', message: '' })
            }
            const page = (pages.get(part) ?? 0) + 1
            pages.set(part, page)
            return { index: scene.index, value: { page } }
          })
        })
      order.set(part, numbered)
      if (!chunk.endsPart) return { done: numbered }
      const saved = pool.run({ type: 'part-save', part }, { thread })
      saved.catch(() => undefined)
      output = output
        .then(() => saved)
        .then(async ({ bytes }) => {
          if (!bytes) return
          if (zip) await zip.add(partName(part), bytes)
          else await sink.write(bytes)
        })
      const written = output
      return { done: Promise.all([numbered, written]).then(([rows]) => rows) }
    },
    partName,
    async finish() {
      await output
      await zip?.finish()
    },
  }
}
