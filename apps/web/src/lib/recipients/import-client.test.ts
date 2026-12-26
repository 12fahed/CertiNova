import { describe, expect, it, vi } from 'vitest'
import { buildXlsx } from './fixtures/xlsx.ts'
import { createImportClient, pageImportPort, type ImportPort } from './import-client.ts'
import { createImportHandler } from './import-handler.ts'
import type { ImportReply, ImportRequest } from './import-protocol.ts'

const encoder = new TextEncoder()

/** A port that parses like the worker, or breaks on demand. */
function fakeWorker(options: { failOn?: ImportRequest['type'] } = {}) {
  const handler = createImportHandler()
  const posted: ImportRequest[] = []
  const port: ImportPort = {
    post(request) {
      posted.push(request)
      if (options.failOn === request.type) {
        queueMicrotask(() => port.onFailure?.('worker crashed'))
        return
      }
      void handler.handle(request).then((reply: ImportReply) => port.onReply?.(reply))
    },
    onReply: null,
    onFailure: null,
    dispose: vi.fn(),
  }
  return { port, posted }
}

describe('import client', () => {
  it('parses CSV and workbooks through the port', async () => {
    vi.stubGlobal('Worker', class {})
    const worker = fakeWorker()
    const client = createImportClient(() => worker.port)
    const csv = await client.csv(encoder.encode('Name;Course\nAsha;Web\n'), { fileName: 'a.csv' })
    expect(csv.table).toEqual({ columns: ['Name', 'Course'], rows: [['Asha', 'Web']] })
    expect(csv.meta.delimiter).toBe(';')

    const bytes = buildXlsx([
      { name: 'Empty', rows: [] },
      { name: 'People', rows: [['Name'], ['Ravi'], ['Meera']] },
    ])
    const book = await client.workbook(bytes, { fileName: 'b.xlsx' })
    expect(book.sheets.map((s) => s.name)).toEqual(['Empty', 'People'])
    expect(book.defaultSheet).toBe('People')
    const sheet = await client.sheet('People')
    expect(sheet.table.rows).toEqual([['Ravi'], ['Meera']])
    expect(sheet.meta.sheetName).toBe('People')
    expect(client.onPage).toBe(false)
    vi.unstubAllGlobals()
  })

  it('turns parse failures into import errors', async () => {
    const client = createImportClient(() => fakeWorker().port, pageImportPort)
    await expect(client.workbook(encoder.encode('not a workbook'))).rejects.toMatchObject({
      name: 'ImportError',
      code: 'not-xlsx',
    })
  })

  it('parses on the page when no worker can start', async () => {
    const open = vi.fn(() => {
      throw new Error('no workers here')
    })
    vi.stubGlobal('Worker', class {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const client = createImportClient(open, pageImportPort)
    const result = await client.csv(encoder.encode('Name\nAsha\n'))
    expect(result.table.rows).toEqual([['Asha']])
    expect(client.onPage).toBe(true)
    vi.unstubAllGlobals()
  })

  it('moves to the page when the worker breaks, and opens the workbook again', async () => {
    vi.stubGlobal('Worker', class {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const worker = fakeWorker({ failOn: 'sheet' })
    const client = createImportClient(() => worker.port, pageImportPort)
    await client.workbook(buildXlsx([{ name: 'S', rows: [['Name'], ['Asha']] }]))
    const sheet = await client.sheet('S')
    expect(sheet.table.rows).toEqual([['Asha']])
    expect(client.onPage).toBe(true)
    expect(worker.port.dispose).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
