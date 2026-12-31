import { parseDesign, type DesignDocument } from '@certinova/render'
import type { Batch, BatchRow, BatchStatus, DataSource } from '@certinova/storage'
import {
  buildRecipientsCsv,
  csvRowsFrom,
  intoFolder,
  listPhotoIds,
  loadBatchPhotos,
  outputTarget,
  validateJob,
  type AssetSource,
  type BatchPhotoSource,
  type GenerateJob,
  type GenerateResult,
  type GenerateRow,
  type OutputDestination,
  type OutputFormat,
  type RowOutcome,
} from '@/lib/generate/index.ts'
import { errorMessage } from '@/lib/errors.ts'
import { PublishProblem, usesUploadedFonts } from '@/lib/signing/publish.ts'
import { batchCsvRows, canRedraw, fromBatchRow, toBatchRows } from '@/lib/issue/batch-rows.ts'
import { storedRecordsOnly } from '@/lib/issue/keys.ts'
import { batchOptions, today, type BatchOptions } from '@/lib/issue/options.ts'
import type { PhotoResolver } from '@/lib/recipients/photo-source.ts'
import type { GenerateRun, RunEnd } from './useGenerateRun.ts'
import type { IssueEnv } from './useIssueEnv.ts'
import type { IssuerKey } from './useIssuerKey.ts'

export interface IssueActionsDeps {
  readonly data: DataSource
  readonly env: IssueEnv
  readonly run: GenerateRun
  /** Design assets from the workspace; photos from the list or from a batch. */
  readonly assets: (photos?: PhotoResolver | BatchPhotoSource) => AssetSource
  /** After every write, so other screens refresh. */
  readonly onWrite?: () => void
  /**
   * Publishes the design snapshot for "Show the certificate image on the verify page" and
   * returns the record's `d`. Absent without the directory.
   */
  readonly publish?: (input: DesignPublishInput) => Promise<Uint8Array>
  /** False when `publish` cannot run now (no directory). Default: `publish` is given. */
  readonly canPublish?: () => boolean
}

export interface DesignPublishInput {
  readonly design: DesignDocument
  readonly assets: AssetSource
  readonly fontsShared: boolean
}

export interface IssueRequest {
  readonly projectId: string
  readonly projectTitle: string
  readonly designId: string
  /** The current design; the batch draws the snapshot `batches.create` takes of it. */
  readonly design: DesignDocument
  readonly listId: string
  readonly rows: readonly GenerateRow[]
  readonly photos: PhotoResolver
  readonly format: OutputFormat
  readonly fileNamePattern: string
  readonly expiryDate: Date | null
  /** Verifiable batches sign with this key; null issues plain certificates. */
  readonly key: IssuerKey | null
  readonly showImage: boolean
  /** Verifiable only: records carry a salted name hash instead of the name. */
  readonly hideNames?: boolean
  /** "I may share these fonts": needed when the image is shown and uploaded fonts are used. */
  readonly fontsShared?: boolean
}

/** Rows a test export draws. */
export const TEST_EXPORT_ROWS = 3

const ROW_FLUSH = 200

export class IssueProblem extends Error {
  override readonly name = 'IssueProblem'
  /** The batch can still be issued with the verify page image turned off. */
  readonly withoutImage: boolean

  constructor(message: string, options: { withoutImage?: boolean } = {}) {
    super(message)
    this.withoutImage = options.withoutImage ?? false
  }
}

export const FONTS_NOT_CONFIRMED =
  'This design uses uploaded fonts. Confirm that they may be shared on the verify page, or turn the image off.'

/** Stores issued rows as the run reports them, a few hundred per write, in row order. */
function createRowWriter(
  data: DataSource,
  batchId: string,
  rows: readonly GenerateRow[],
): { push(outcomes: readonly RowOutcome[]): void; flush(): Promise<void> } {
  let buffer: RowOutcome[] = []
  let chain: Promise<void> = Promise.resolve()
  let failure: unknown = null

  const write = (outcomes: RowOutcome[]) => {
    chain = chain.then(async () => {
      if (failure) return
      const input = toBatchRows(outcomes, (index) => rows[index])
      if (input.length === 0) return
      try {
        await data.batches.addRows(batchId, input, listPhotoIds(outcomes))
      } catch (error) {
        failure = error
      }
    })
  }

  return {
    push(outcomes) {
      buffer.push(...outcomes)
      if (buffer.length >= ROW_FLUSH) {
        write(buffer)
        buffer = []
      }
    },
    async flush() {
      if (buffer.length > 0) write(buffer)
      buffer = []
      await chain
      if (failure) throw failure
    },
  }
}

function batchStatus(result: GenerateResult): BatchStatus {
  if (result.status === 'done') return result.issued > 0 ? 'issued' : 'failed'
  return result.status
}

/** Issue, test export, download again, CSV and delete: the Issue screen's actions. */
export function createIssueActions(deps: IssueActionsDeps) {
  const { data, env, run } = deps
  const onWrite = deps.onWrite ?? (() => {})
  let busy: Promise<unknown> | null = null

  function track<T>(work: Promise<T>): Promise<T> {
    busy = work
    const clear = () => {
      if (busy === work) busy = null
    }
    work.then(clear, clear)
    return work
  }

  /** A folder for one file per row where the platform has folders, else one file. */
  function chooseOutput(
    format: OutputFormat,
    projectTitle: string,
    rowCount: number,
  ): Promise<OutputDestination | null> {
    if (intoFolder(format) && env.chooseFolder) return env.chooseFolder(projectTitle)
    return env.chooseSink(outputTarget(format, projectTitle, rowCount))
  }

  function deliver(end: RunEnd): void {
    const output = end.output
    if (output?.kind === 'memory' && end.result.status === 'done') {
      env.download(output.blob, output.name)
    }
  }

  function issueJob(
    request: IssueRequest,
    kind: GenerateJob['kind'],
    issueDate: Date,
    designHash?: Uint8Array,
  ) {
    return {
      kind,
      design: request.design,
      rows: request.rows,
      format: request.format,
      fileNamePattern: request.fileNamePattern,
      projectTitle: request.projectTitle,
      issueDate,
      expiryDate: request.expiryDate,
      ...(kind === 'verifiable' && designHash ? { designHash } : {}),
      ...(request.key && request.hideNames ? { privacyMode: true } : {}),
    } satisfies GenerateJob
  }

  /** Checks a job without running it: the sentence to show, or null when it can run. */
  function problemOf(job: GenerateJob, request: Pick<IssueRequest, 'key'>): string | null {
    // validateJob checks dates for records only; plain certificates print the end date too.
    if (job.expiryDate && job.expiryDate < job.issueDate) return 'The end date is before today.'
    const problem = validateJob(job, {
      ...(request.key && { keys: request.key.provider }),
      verifyOrigin: env.verifyOrigin,
    })
    if (!problem) return null
    switch (problem.code) {
      case 'no_rows':
        return 'There are no ready rows to issue.'
      case 'project_title_missing':
        return 'The project needs a name first.'
      case 'name_field_missing':
        return 'The design has no name field. Mark one field as the name in the studio.'
      case 'expiry_before_issue':
        return 'The end date is before today.'
      case 'signer_missing':
        return 'Verifiable certificates need a signing key.'
      default:
        return problem.message
    }
  }

  async function issue(request: IssueRequest): Promise<void> {
    if (run.running.value || busy) return
    const kind = request.key ? 'verifiable' : 'plain'
    const issueDate = today(env.now())
    const draft = issueJob(request, kind, issueDate)
    const problem = problemOf(draft, request)
    if (problem) throw new IssueProblem(problem)
    if (kind === 'verifiable' && request.showImage) {
      if (!deps.publish || deps.canPublish?.() === false) {
        throw new IssueProblem('The verify page image needs the CertiNova directory.', {
          withoutImage: true,
        })
      }
      if (usesUploadedFonts(request.design) && !request.fontsShared) {
        throw new IssueProblem(FONTS_NOT_CONFIRMED)
      }
    }
    // First thing after the click: the save dialog needs the user gesture.
    const sink = await chooseOutput(request.format, request.projectTitle, request.rows.length)
    if (!sink) return
    await track(issueWith(request, kind, issueDate, sink))
  }

  async function issueWith(
    request: IssueRequest,
    kind: 'plain' | 'verifiable',
    issueDate: Date,
    sink: OutputDestination,
  ): Promise<void> {
    const options: BatchOptions = {
      projectTitle: request.projectTitle,
      fileNamePattern: request.fileNamePattern,
      issueDate: issueDate.getTime(),
      expiryDate: request.expiryDate?.getTime() ?? null,
      hideNames: kind === 'verifiable' && request.hideNames === true,
    }
    let batch: Batch
    try {
      batch = await data.batches.create({
        projectId: request.projectId,
        kind,
        status: 'issuing',
        designId: request.designId,
        recipientListId: request.listId,
        keyId: request.key?.keyId ?? null,
        options: { ...options },
      })
    } catch (error) {
      await sink.abort()
      throw new IssueProblem(errorMessage(error))
    }
    onWrite()
    const snapshot = batch.designVersionId
      ? await data.designVersions.get(batch.designVersionId).catch(() => null)
      : null
    const parsed = snapshot ? parseDesign(snapshot.document) : null
    const design = parsed?.ok ? parsed.value : request.design
    // Publish what the batch draws: the design version it pinned.
    let designHash: Uint8Array | undefined
    if (kind === 'verifiable' && request.showImage && deps.publish) {
      try {
        designHash = await deps.publish({
          design,
          assets: deps.assets(request.photos),
          fontsShared: request.fontsShared ?? false,
        })
      } catch (cause) {
        await data.batches.delete(batch.id).catch(() => undefined)
        await sink.abort()
        onWrite()
        if (cause instanceof PublishProblem) {
          throw new IssueProblem(cause.message, { withoutImage: cause.withoutImage })
        }
        throw new IssueProblem(errorMessage(cause), { withoutImage: true })
      }
    }
    const writer = createRowWriter(data, batch.id, request.rows)
    let result: GenerateResult | null = null
    let error: string | null = null
    try {
      result = await run.start(
        { purpose: 'issue', total: request.rows.length, batchId: batch.id },
        issueJob({ ...request, design }, kind, issueDate, designHash),
        {
          assets: deps.assets(request.photos),
          sink,
          ...(request.key && { keys: request.key.provider }),
          usage: env.usage,
          verifyOrigin: env.verifyOrigin,
          onRows: (rows) => writer.push(rows),
        },
      )
      await writer.flush()
    } catch (cause) {
      error = `The batch was drawn, but not saved. ${errorMessage(cause)}`
    }
    const status: BatchStatus = error || !result ? 'failed' : batchStatus(result)
    await data.batches.setStatus(batch.id, status).catch(() => undefined)
    onWrite()
    const end: RunEnd = {
      result: result ?? emptyResult(),
      output: result?.status === 'done' ? result.output : null,
      error,
      batchId: batch.id,
    }
    run.finish(end)
    deliver(end)
  }

  async function testExport(request: IssueRequest): Promise<void> {
    if (run.running.value || busy) return
    const rows = request.rows.slice(0, TEST_EXPORT_ROWS)
    const job = issueJob({ ...request, rows }, 'sample', today(env.now()))
    const problem = problemOf(job, { key: null })
    if (problem) throw new IssueProblem(problem)
    const target = outputTarget(request.format, request.projectTitle, rows.length)
    await track(
      (async () => {
        const result = await run.start({ purpose: 'test', total: rows.length }, job, {
          assets: deps.assets(request.photos),
          sink: env.memorySink(target),
          verifyOrigin: env.verifyOrigin,
        })
        const output =
          result.output?.kind === 'memory'
            ? { ...result.output, name: `Test export - ${target.name}` }
            : result.output
        const end: RunEnd = { result, output, error: null, batchId: null }
        run.finish(end)
        deliver(end)
      })(),
    )
  }

  async function readRows(batchId: string): Promise<BatchRow[]> {
    const out: BatchRow[] = []
    for (;;) {
      const page = await data.batches.rows(batchId, { offset: out.length, limit: 1000 })
      out.push(...page)
      if (page.length < 1000) return out
    }
  }

  /** Draws an issued batch again from its stored rows, records and photos. */
  async function downloadAgain(
    batch: Batch,
    format: OutputFormat,
    projectTitle: string,
  ): Promise<void> {
    if (run.running.value || busy) return
    if (batch.purgedAt !== null) throw new IssueProblem('The rows of this batch were removed.')
    if (batch.kind === 'sample') throw new IssueProblem('Test exports are not kept.')
    const sink = await chooseOutput(format, projectTitle, batch.rowCount)
    if (!sink) return
    await track(
      (async () => {
        try {
          const options = batchOptions(batch)
          const version = batch.designVersionId
            ? await data.designVersions.get(batch.designVersionId)
            : null
          const parsed = version ? parseDesign(version.document) : null
          if (!parsed?.ok) {
            throw new IssueProblem(
              'The design this batch used was deleted, so it cannot be drawn again.',
            )
          }
          const rows = (await readRows(batch.id)).map((row, i) => fromBatchRow(row, i + 1).row)
          if (rows.length === 0) throw new IssueProblem('This batch has no rows to draw.')
          if (!canRedraw(batch.kind, rows)) {
            throw new IssueProblem('Some rows of this batch have no signed record.')
          }
          const photos = await loadBatchPhotos(data.batches, batch.id)
          const job: GenerateJob = {
            kind: batch.kind,
            design: parsed.value,
            rows,
            format,
            projectTitle: options?.projectTitle ?? projectTitle,
            issueDate: new Date(options?.issueDate ?? today(new Date(batch.createdAt)).getTime()),
            expiryDate: options?.expiryDate ? new Date(options.expiryDate) : null,
            ...(options && { fileNamePattern: options.fileNamePattern }),
            ...(options?.hideNames && { privacyMode: true }),
          }
          const result = await run.start(
            { purpose: 'again', total: rows.length, batchId: batch.id },
            job,
            {
              assets: deps.assets(photos),
              sink,
              keys: storedRecordsOnly,
              verifyOrigin: env.verifyOrigin,
            },
          )
          const end: RunEnd = { result, output: result.output, error: null, batchId: batch.id }
          run.finish(end)
          deliver(end)
        } catch (error) {
          await sink.abort()
          throw error instanceof IssueProblem ? error : new IssueProblem(errorMessage(error))
        }
      })(),
    )
  }

  /** The recipients of a finished run as CSV: names, emails, file names, links and short IDs. */
  function resultCsv(result: GenerateResult, projectTitle: string): void {
    const csv = buildRecipientsCsv(csvRowsFrom(result.rows))
    env.download(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `${projectTitle} - recipients.csv`,
    )
  }

  async function batchCsv(batch: Batch): Promise<void> {
    if (batch.purgedAt !== null) throw new IssueProblem('The rows of this batch were removed.')
    const [rows, project] = await Promise.all([
      readRows(batch.id),
      data.projects.get(batch.projectId),
    ])
    const csv = buildRecipientsCsv(batchCsvRows(rows, batch.kind, env.verifyOrigin))
    const title = batchOptions(batch)?.projectTitle ?? project?.name ?? 'Certificates'
    env.download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${title} - recipients.csv`)
  }

  async function deleteBatch(batch: Batch): Promise<void> {
    await data.batches.delete(batch.id)
    onWrite()
  }

  return {
    issue,
    testExport,
    downloadAgain,
    resultCsv,
    batchCsv,
    deleteBatch,
    problemOf: (request: IssueRequest) =>
      problemOf(issueJob(request, request.key ? 'verifiable' : 'plain', today(env.now())), request),
    /** Stops the running batch and waits until it is marked cancelled. */
    async cancel(): Promise<void> {
      run.cancel()
      await busy?.catch(() => undefined)
    },
  }
}

export type IssueActions = ReturnType<typeof createIssueActions>

function emptyResult(): GenerateResult {
  return {
    status: 'failed',
    rows: [],
    failures: [],
    issued: 0,
    output: null,
    elapsedMs: 0,
    threads: 0,
    fellBack: false,
  }
}
