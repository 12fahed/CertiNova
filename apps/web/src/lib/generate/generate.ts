import {
  DESIGN_HASH_LENGTH,
  buildVerifyUrl,
  toEpochDays,
  type RandomSource,
} from '@certinova/record'
import { photoFields, rowPhotos, loadDesignAssets, type AssetSource } from './assets.ts'
import { GenerateError, RowError, toRowFailure, type RowFailure } from './errors.ts'
import { createFileNamer } from './file-names.ts'
import {
  DEFAULT_VERIFY_ORIGIN,
  PART_PAGES,
  designForKind,
  nameField,
  pngScale,
  rowSource,
  type GenerateJob,
  type GenerateRow,
} from './job.ts'
import type { RowOutcome } from './outcome.ts'
import { ThreadFailure, type ThreadPool } from './pool.ts'
import { createRateMeter } from './progress.ts'
import type { AssetData, ThreadContext } from './protocol.ts'
import { createRecordIssuer, sampleKeyProvider, type KeyProvider } from './records.ts'
import type { OutputDestination, SavedOutput } from './sinks.ts'
import { noUsageReporter, type UsageReporter } from './usage.ts'
import { createFormatWriter, type RowWrite, type WriterChunk } from './writers.ts'

/** Starts the threads for a job, with the job's design and assets loaded in each. */
export type PoolFactory = (context: ThreadContext) => Promise<ThreadPool>

export interface GenerateDeps {
  readonly assets: AssetSource
  /** Opened by the caller, in the click handler: see `chooseOutputSink`. A folder sink gets
   * one file per row (not for a combined PDF). */
  readonly sink: OutputDestination
  readonly pool: PoolFactory
  /** Verifiable jobs: the issuer's signing key. */
  readonly keys?: KeyProvider
  readonly usage?: UsageReporter
  /** Origin of the verify site in the URLs. Default DEFAULT_VERIFY_ORIGIN. */
  readonly verifyOrigin?: string
  readonly random?: RandomSource
  readonly now?: () => number
  readonly onProgress?: (progress: GenerateProgress) => void
  /** Each chunk's rows, in row order, as they reach the output: store records here. */
  readonly onRows?: (rows: readonly RowOutcome[]) => void
  /** Rows per thread task. Default by format. */
  readonly chunkSize?: number
}

export type GenerateState =
  'starting' | 'running' | 'paused' | 'finishing' | 'done' | 'cancelled' | 'failed'

export interface GenerateProgress {
  readonly state: GenerateState
  /** Rows finished, drawn or failed. */
  readonly done: number
  readonly failed: number
  readonly total: number
  /** Over the last few seconds; null at the start and while paused. */
  readonly ratePerSecond: number | null
  readonly secondsLeft: number | null
  readonly threads: number
}

export interface GenerateResult {
  readonly status: 'done' | 'cancelled' | 'failed'
  /** Every row that was handled, in row order. */
  readonly rows: readonly RowOutcome[]
  readonly failures: readonly RowOutcome[]
  /** Certificates in the output. */
  readonly issued: number
  readonly output: SavedOutput | null
  readonly error?: { readonly code: string; readonly message: string }
  readonly elapsedMs: number
  readonly threads: number
  /** True when the workers failed and the page drew. */
  readonly fellBack: boolean
}

export interface GenerateController {
  readonly state: GenerateState
  progress(): GenerateProgress
  /** Stops handing out rows; rows already on a thread finish. */
  pause(): void
  resume(): void
  /** Stops the threads and discards the output. */
  cancel(): void
  /** Never rejects. */
  readonly result: Promise<GenerateResult>
}

/** Checks a job before any work, so the UI can explain. Null when it can run. */
export function validateJob(
  job: GenerateJob,
  deps: Pick<GenerateDeps, 'keys' | 'verifyOrigin'> = {},
): GenerateError | null {
  if (rowSource(job.rows).count === 0) return new GenerateError('no_rows', 'There are no rows')
  if (job.projectTitle.trim() === '') {
    return new GenerateError('project_title_missing', 'The project needs a title')
  }
  if (job.kind === 'plain') return null
  if (nameField(job.design) === null) {
    return new GenerateError('name_field_missing', 'The design has no name field')
  }
  if (job.kind === 'verifiable' && !deps.keys) {
    return new GenerateError('signer_missing', 'Verifiable certificates need a signing key')
  }
  try {
    buildVerifyUrl(deps.verifyOrigin ?? DEFAULT_VERIFY_ORIGIN, {
      cbor: new Uint8Array(1),
      signature: new Uint8Array(1),
    })
  } catch (error) {
    return new GenerateError('invalid_origin', (error as Error).message)
  }
  if (job.expiryDate && toEpochDays(job.expiryDate) < toEpochDays(job.issueDate)) {
    return new GenerateError('expiry_before_issue', 'The end date is before the issue date')
  }
  if (job.designHash && job.designHash.length !== DESIGN_HASH_LENGTH) {
    return new GenerateError('design_hash_invalid', 'The design hash has the wrong length')
  }
  return null
}

export function defaultChunkSize(job: GenerateJob): number {
  const { format } = job
  if (format.type === 'pdf-combined') return 20
  if (format.type === 'pdf-zip') return 4
  return format.scale === 'print' ? 1 : format.scale === 2 ? 2 : 4
}

interface PreparedRow {
  readonly index: number
  readonly fileName: string
  readonly photos: readonly string[]
  readonly outcome: Omit<RowOutcome, 'status' | 'fileName' | 'photos'>
}

interface Chunk extends WriterChunk {
  readonly prepared: readonly PreparedRow[]
  /** Rows that failed before drawing (no record). */
  readonly early: readonly RowOutcome[]
}

const noop = () => undefined

/** Runs a job: records on the page, drawing on the pool, output streamed in row order. */
export function startGenerate(job: GenerateJob, deps: GenerateDeps): GenerateController {
  const now = deps.now ?? (() => performance.now())
  const source = rowSource(job.rows)
  const total = source.count
  const meter = createRateMeter()
  const outcomes: RowOutcome[] = []
  const inflight = new Set<Promise<void>>()
  let state: GenerateState = 'starting'
  let failed = 0
  let pool: ThreadPool | null = null
  let fatal: unknown = null
  let cancelled = false
  let paused = false
  let wake: () => void = noop
  let changed = new Promise<void>((resolve) => (wake = resolve))
  const started = now()

  function signal(): void {
    wake()
    changed = new Promise((resolve) => (wake = resolve))
  }

  function progress(): GenerateProgress {
    const done = outcomes.length
    const running = state === 'running'
    return {
      state,
      done,
      failed,
      total,
      ratePerSecond: running ? meter.rate() : null,
      secondsLeft: running ? meter.secondsLeft(done, total) : null,
      threads: pool?.size ?? 0,
    }
  }

  function setState(next: GenerateState): void {
    if (state === next) return
    state = next
    deps.onProgress?.(progress())
  }

  async function gate(maxInFlight: () => number): Promise<boolean> {
    for (;;) {
      if (cancelled || fatal) return false
      if (paused) await changed
      else if (inflight.size >= maxInFlight()) await Promise.race([changed, ...inflight])
      else return true
    }
  }

  function report(chunk: Chunk, writes: readonly RowWrite[]): void {
    const byIndex = new Map(writes.map((write) => [write.index, write]))
    const rows: RowOutcome[] = [...chunk.early]
    for (const prepared of chunk.prepared) {
      const write = byIndex.get(prepared.index)
      const failure: RowFailure | undefined =
        !write || 'failure' in write
          ? (write?.failure ?? { code: 'render_failed', message: 'No result' })
          : undefined
      const { record, ...base } = prepared.outcome
      rows.push(
        failure
          ? { ...base, status: 'failed', fileName: '', photos: [], failure }
          : {
              ...base,
              ...(record && { record }),
              status: 'ok',
              fileName: (write && 'value' in write && write.value.fileName) || prepared.fileName,
              photos: prepared.photos,
              ...(write && 'value' in write && write.value.page && { page: write.value.page }),
            },
      )
    }
    rows.sort((a, b) => a.index - b.index)
    for (const row of rows) if (row.status === 'failed') failed++
    outcomes.push(...rows)
    meter.record(outcomes.length, now())
    deps.onRows?.(rows)
    deps.onProgress?.(progress())
  }

  async function execute(): Promise<SavedOutput | null> {
    const problem = validateJob(job, deps)
    if (problem) throw problem
    const origin = deps.verifyOrigin ?? DEFAULT_VERIFY_ORIGIN
    const design = designForKind(job.design, job.kind)
    const signer =
      job.kind === 'sample'
        ? await sampleKeyProvider(deps.random).signer()
        : job.kind === 'verifiable'
          ? await deps.keys!.signer()
          : undefined
    const issuer = createRecordIssuer(job, {
      origin,
      ...(signer && { signer }),
      ...(deps.random && { random: deps.random }),
    })
    const context: ThreadContext = {
      design,
      painter: job.format.type === 'png-zip' ? 'png' : 'pdf',
      pngScale: pngScale(job.format),
      title: job.projectTitle,
      ...(await loadDesignAssets(design, deps.assets)),
    }
    if (cancelled) return null
    pool = await deps.pool(context)
    if (cancelled) return null
    const writer = createFormatWriter({
      format: job.format,
      pool,
      sink: deps.sink,
      projectTitle: job.projectTitle,
      rowCount: total,
      mtime: zipDate(job.issueDate),
    })
    const namer = createFileNamer({
      design,
      projectTitle: job.projectTitle,
      ...(job.fileNamePattern !== undefined && { pattern: job.fileNamePattern }),
      extension: job.format.type === 'png-zip' ? 'png' : 'pdf',
    })
    const name = nameField(design)
    const fields = photoFields(design)
    const chunkSize = Math.max(1, deps.chunkSize ?? defaultChunkSize(job))
    const activePool = pool

    async function prepare(rows: readonly GenerateRow[], start: number): Promise<Chunk> {
      const part = Math.floor(start / PART_PAGES)
      const end = start + rows.length
      const prepared: PreparedRow[] = []
      const early: RowOutcome[] = []
      const tasks: WriterChunk['rows'][number][] = []
      const assets: Record<string, AssetData> = {}
      for (const [offset, row] of rows.entries()) {
        const index = start + offset
        const base = {
          index,
          number: row.number,
          kind: job.kind,
          name: name === null ? '' : (row.values[name] ?? ''),
          ...(row.email && { email: row.email }),
        }
        try {
          const record = await issuer.issue(row)
          const system = issuer.system(record)
          const photos = await rowPhotos(fields, row.values, deps.assets)
          const keys = Object.values(photos).map((photo) => photo.asset)
          for (const key of keys) {
            if (key in assets) continue
            const data = await deps.assets.read(key)
            if (data) assets[key] = data
          }
          const fileName =
            writer.partName(part) ??
            namer.next({
              number: row.number,
              values: row.values,
              shortId: system.shortId,
              issueDate: system.issueDate,
            })
          prepared.push({
            index,
            fileName,
            photos: keys,
            outcome: { ...base, ...(record && { record }) },
          })
          tasks.push({
            index,
            values: row.values,
            system,
            photos,
            fileName,
            ...(record && { verifyUrl: record.url }),
          })
        } catch (error) {
          if (!(error instanceof RowError)) throw error
          early.push({
            ...base,
            status: 'failed',
            fileName: '',
            photos: [],
            failure: toRowFailure(error),
          })
        }
      }
      return {
        part,
        endsPart: end % PART_PAGES === 0 || end === total,
        rows: tasks,
        assets,
        prepared,
        early,
      }
    }

    let dispatched: Promise<unknown> = Promise.resolve()
    let reported: Promise<void> = Promise.resolve()

    function launch(chunk: Chunk): void {
      const rendered = chunk.rows.length > 0 ? writer.render(chunk) : null
      rendered?.catch(noop)
      const committed = dispatched.then(() =>
        rendered ? rendered.then((r) => writer.commit(chunk, r)) : { done: Promise.resolve([]) },
      )
      dispatched = committed
      dispatched.catch(noop)
      const done = reported
        .then(() => committed)
        .then((c) => c.done)
        .then((writes) => report(chunk, writes))
      reported = done
      const tracked: Promise<void> = done
        .catch((error: unknown) => {
          fatal ??= error
          signal()
        })
        .finally(() => inflight.delete(tracked))
      inflight.add(tracked)
    }

    setState(paused ? 'paused' : 'running')
    meter.record(0, now())
    let index = 0
    while (index < total && (await gate(() => 2 * Math.max(1, activePool.size)))) {
      const size = Math.min(chunkSize, total - index, PART_PAGES - (index % PART_PAGES))
      const rows = await source.read(index, size)
      if (rows.length === 0) break
      launch(await prepare(rows.slice(0, size), index))
      index += Math.min(rows.length, size)
    }
    await Promise.allSettled([...inflight])
    if (cancelled) return null
    if (fatal) throw fatal
    setState('finishing')
    await writer.finish()
    return deps.sink.close()
  }

  const result = execute().then(
    async (output): Promise<GenerateResult> => {
      if (cancelled || !output) return finish('cancelled', null)
      const issued = outcomes.length - failed
      if (job.kind !== 'sample' && issued > 0) {
        await Promise.resolve(
          (deps.usage ?? noUsageReporter).generate({
            kind: job.kind,
            count: issued,
            format: job.format.type,
          }),
        ).catch(noop)
      }
      return finish('done', output)
    },
    (error: unknown) => finish(cancelled ? 'cancelled' : 'failed', null, error),
  )

  async function finish(
    status: GenerateResult['status'],
    output: SavedOutput | null,
    error?: unknown,
  ): Promise<GenerateResult> {
    const threads = pool?.size ?? 0
    const fellBack = pool?.fellBack ?? false
    pool?.dispose()
    if (status !== 'done') await deps.sink.abort().catch(noop)
    setState(status)
    return {
      status,
      rows: outcomes,
      failures: outcomes.filter((row) => row.status === 'failed'),
      issued: outcomes.length - failed,
      output,
      ...(status === 'failed' && { error: describe(error) }),
      elapsedMs: now() - started,
      threads,
      fellBack,
    }
  }

  return {
    get state() {
      return state
    },
    progress,
    pause() {
      if (paused || cancelled || isFinal(state)) return
      paused = true
      meter.reset()
      if (state === 'running') setState('paused')
      signal()
    },
    resume() {
      if (!paused || cancelled || isFinal(state)) return
      paused = false
      meter.record(outcomes.length, now())
      if (state === 'paused') setState('running')
      signal()
    },
    cancel() {
      if (cancelled || isFinal(state)) return
      cancelled = true
      pool?.dispose()
      signal()
    },
    result,
  }
}

function isFinal(state: GenerateState): boolean {
  return state === 'done' || state === 'cancelled' || state === 'failed'
}

function describe(error: unknown): { code: string; message: string } {
  if (error instanceof GenerateError) return { code: error.code, message: error.message }
  if (error instanceof ThreadFailure) return { code: 'thread_failed', message: error.message }
  const message = error instanceof Error ? error.message : String(error)
  return { code: 'output_failed', message }
}

// fflate stores DOS dates, which start in 1980.
function zipDate(date: Date): Date {
  const min = new Date(1980, 0, 2)
  return date < min ? min : date
}
