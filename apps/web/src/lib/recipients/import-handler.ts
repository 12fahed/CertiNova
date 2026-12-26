import { parseCsv } from './csv.ts'
import type { ImportReply, ImportRequest } from './import-protocol.ts'
import { ImportError } from './table.ts'
import { openWorkbook, type Workbook, type XlsxReader } from './xlsx.ts'

export interface ImportHandler {
  handle(request: ImportRequest): Promise<ImportReply>
}

/** Parses files for the import worker, or on the page when no worker starts. Keeps one workbook. */
export function createImportHandler(reader?: XlsxReader): ImportHandler {
  let workbook: Workbook | null = null

  async function run(request: ImportRequest): Promise<ImportReply> {
    const { id } = request
    switch (request.type) {
      case 'csv': {
        const result = parseCsv(request.bytes, {
          ...(request.fileName !== undefined && { fileName: request.fileName }),
          ...(request.hasHeader !== undefined && { hasHeader: request.hasHeader }),
        })
        return { id, ok: true, kind: 'table', result }
      }
      case 'xlsx': {
        workbook = null
        workbook = await openWorkbook(request.bytes, {
          ...(request.fileName !== undefined && { fileName: request.fileName }),
          ...(reader && { reader }),
        })
        return {
          id,
          ok: true,
          kind: 'workbook',
          sheets: workbook.sheets,
          defaultSheet: workbook.defaultSheet,
        }
      }
      case 'sheet': {
        if (!workbook) throw new ImportError('sheet-not-found', 'Choose the file again.')
        const result = workbook.read(request.sheet, {
          ...(request.hasHeader !== undefined && { hasHeader: request.hasHeader }),
        })
        return { id, ok: true, kind: 'table', result }
      }
    }
  }

  // One request at a time, in order: a sheet read waits for its workbook.
  let queue: Promise<unknown> = Promise.resolve()

  return {
    handle(request) {
      const reply = queue.then(() => settle(request))
      queue = reply
      return reply
    },
  }

  async function settle(request: ImportRequest): Promise<ImportReply> {
    try {
      return await run(request)
    } catch (error) {
      if (error instanceof ImportError) {
        return { id: request.id, ok: false, code: error.code, message: error.message }
      }
      return {
        id: request.id,
        ok: false,
        code: null,
        message: 'The file could not be read. It may be damaged.',
      }
    }
  }
}
