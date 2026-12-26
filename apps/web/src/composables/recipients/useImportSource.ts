import { onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import { errorMessage } from '@/lib/errors.ts'
import { fetchGoogleSheet } from '@/lib/recipients/google-sheets.ts'
import { createImportClient, type ImportClient } from '@/lib/recipients/import-client.ts'
import { parsePaste } from '@/lib/recipients/paste.ts'
import type { HeaderOption, ImportResult } from '@/lib/recipients/table.ts'
import type { SheetInfo } from '@/lib/recipients/xlsx.ts'

export type ImportSourceKind = 'file' | 'paste' | 'sheet' | 'empty'

/** The parts of a `File` this reads, so tests can pass plain objects. */
export interface PickedFile {
  readonly name: string
  arrayBuffer(): Promise<ArrayBuffer>
}

export interface ImportSource {
  readonly result: ShallowRef<ImportResult | null>
  readonly error: Ref<string | null>
  readonly busy: Ref<boolean>
  /** Sheets of a picked workbook; empty for other sources. */
  readonly sheets: ShallowRef<readonly SheetInfo[]>
  readonly sheet: Ref<string | null>
  readonly hasHeader: Ref<HeaderOption>
  /** How long the last parse took, in ms. */
  readonly parseMs: Ref<number | null>
  readFile(file: PickedFile): Promise<void>
  readPaste(text: string): void
  readSheetLink(link: string): Promise<void>
  chooseSheet(name: string): Promise<void>
  setHeader(hasHeader: boolean): Promise<void>
  reset(): void
}

const isWorkbook = (name: string, bytes: Uint8Array): boolean =>
  /\.(xlsx|xlsm|xls)$/i.test(name) || (bytes[0] === 0x50 && bytes[1] === 0x4b)

/**
 * P5.1–P5.3: reads a file, pasted text or a public Google Sheet into a table to preview. Files
 * are parsed in the import worker.
 */
export function useImportSource(
  options: { client?: () => ImportClient; fetch?: typeof fetch } = {},
): ImportSource {
  const client = options.client ?? createImportClient
  const result = shallowRef<ImportResult | null>(null)
  const error = ref<string | null>(null)
  const busy = ref(false)
  const sheets = shallowRef<readonly SheetInfo[]>([])
  const sheet = ref<string | null>(null)
  const hasHeader = ref<HeaderOption>('auto')
  const parseMs = ref<number | null>(null)
  let parser: ImportClient | null = null
  let last: (() => Promise<ImportResult>) | null = null
  let run = 0
  let abort: AbortController | null = null

  const getParser = (): ImportClient => (parser ??= client())

  /** Runs a read; a newer one wins. */
  async function read(work: () => Promise<ImportResult>): Promise<void> {
    const mine = ++run
    busy.value = true
    error.value = null
    const started = performance.now()
    try {
      const value = await work()
      if (mine !== run) return
      result.value = value
      parseMs.value = Math.round(performance.now() - started)
    } catch (cause) {
      if (mine !== run) return
      result.value = null
      error.value = errorMessage(cause)
    } finally {
      if (mine === run) busy.value = false
    }
  }

  function reset(): void {
    run++
    abort?.abort()
    abort = null
    result.value = null
    error.value = null
    busy.value = false
    sheets.value = []
    sheet.value = null
    hasHeader.value = 'auto'
    parseMs.value = null
    last = null
  }

  async function readFile(file: PickedFile): Promise<void> {
    reset()
    busy.value = true
    const bytes = new Uint8Array(await file.arrayBuffer())
    const fileName = file.name
    if (isWorkbook(fileName, bytes)) {
      const mine = run
      try {
        const opened = await getParser().workbook(bytes, { fileName })
        if (mine !== run) return
        sheets.value = opened.sheets
        sheet.value = opened.defaultSheet
      } catch (cause) {
        if (mine !== run) return
        busy.value = false
        error.value = errorMessage(cause)
        return
      }
      last = () => getParser().sheet(sheet.value ?? '', { hasHeader: hasHeader.value })
    } else {
      last = () => getParser().csv(bytes, { fileName, hasHeader: hasHeader.value })
    }
    await read(last)
  }

  function readPaste(text: string): void {
    reset()
    if (text.trim() === '') return
    last = async () => parsePaste(text, { hasHeader: hasHeader.value })
    void read(last)
  }

  async function readSheetLink(link: string): Promise<void> {
    reset()
    const controller = new AbortController()
    abort = controller
    last = () =>
      fetchGoogleSheet(link, {
        hasHeader: hasHeader.value,
        signal: controller.signal,
        ...(options.fetch && { fetch: options.fetch }),
      })
    await read(last)
  }

  async function chooseSheet(name: string): Promise<void> {
    sheet.value = name
    hasHeader.value = 'auto'
    if (last) await read(last)
  }

  async function setHeader(value: boolean): Promise<void> {
    hasHeader.value = value
    if (last) await read(last)
  }

  onScopeDispose(() => {
    run++
    abort?.abort()
    parser?.dispose()
  })

  return {
    result,
    error,
    busy,
    sheets,
    sheet,
    hasHeader,
    parseMs,
    readFile,
    readPaste,
    readSheetLink,
    chooseSheet,
    setHeader,
    reset,
  }
}
