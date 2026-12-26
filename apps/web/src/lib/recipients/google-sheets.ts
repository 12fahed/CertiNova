import { parseDelimitedText, type CsvOptions } from './csv.ts'
import { decodeText } from './encoding.ts'
import { ImportError, MAX_FILE_BYTES, type ImportResult } from './table.ts'

export type SheetRef =
  | { readonly kind: 'doc'; readonly id: string; readonly gid: string | null }
  /** A "Publish to web" link: its id is not the spreadsheet id. */
  | { readonly kind: 'published'; readonly id: string; readonly gid: string | null }

const ID = /^[A-Za-z0-9_-]{25,}$/
const PUBLISHED_ID = /^2PACX-[A-Za-z0-9_-]+$/

function gidOf(url: URL): string | null {
  const fromHash = /(?:^|[#&])gid=(\d+)/.exec(url.hash)?.[1]
  const gid = fromHash ?? url.searchParams.get('gid')
  return gid && /^\d+$/.test(gid) ? gid : null
}

/**
 * The spreadsheet behind a Google Sheets link: share and edit links (with `/u/0/`, `?gid=` or
 * `#gid=`), "Publish to web" links (`/d/e/2PACX-…/pub` or `/pubhtml`), old `?key=` links, or a
 * bare spreadsheet id. Null when it is not a Sheets link.
 */
export function parseSheetsUrl(input: string): SheetRef | null {
  const text = input.trim()
  if (ID.test(text)) return { kind: 'doc', id: text, gid: null }
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (url.hostname !== 'docs.google.com') return null
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[0] !== 'spreadsheets' && parts[0] !== 'spreadsheet') return null
  const gid = gidOf(url)

  const d = parts.indexOf('d')
  if (d >= 0) {
    if (parts[d + 1] === 'e' && PUBLISHED_ID.test(parts[d + 2] ?? '')) {
      return { kind: 'published', id: parts[d + 2]!, gid }
    }
    const id = parts[d + 1] ?? ''
    return ID.test(id) ? { kind: 'doc', id, gid } : null
  }
  const key = url.searchParams.get('key') ?? url.searchParams.get('id')
  return key && ID.test(key) ? { kind: 'doc', id: key, gid } : null
}

const BASE = 'https://docs.google.com/spreadsheets/d/'

/** CSV endpoints to try in order. Both answer with CORS headers for public sheets. */
export function csvUrls(ref: SheetRef): string[] {
  const gid = ref.gid === null ? '' : `&gid=${ref.gid}`
  if (ref.kind === 'published') {
    const single = ref.gid === null ? '' : '&single=true'
    return [`${BASE}e/${ref.id}/pub?output=csv${gid}${single}`]
  }
  return [
    `${BASE}${ref.id}/export?format=csv${gid}`,
    // gviz ignores an unknown gid and pads empty columns, so it is only the fallback.
    `${BASE}${ref.id}/gviz/tq?tqx=out:csv${gid}`,
  ]
}

/** A clean link to keep with the list, without tracking parameters. */
export function sheetUrl(ref: SheetRef): string {
  const gid = ref.gid === null ? '' : `#gid=${ref.gid}`
  return ref.kind === 'published'
    ? `${BASE}e/${ref.id}/pubhtml${gid}`
    : `${BASE}${ref.id}/edit${gid}`
}

export const NOT_PUBLIC_MESSAGE =
  'This sheet is not public. In Google Sheets, open Share → General access → Anyone with the link, then try again.'

export interface SheetsOptions extends Pick<CsvOptions, 'hasHeader'> {
  readonly fetch?: typeof fetch
  readonly signal?: AbortSignal
}

type Attempt =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly error: ImportError; readonly network: boolean }

function isLogin(url: string): boolean {
  try {
    const host = new URL(url).hostname
    return host === 'accounts.google.com' || host.endsWith('.accounts.google.com')
  } catch {
    return false
  }
}

async function attempt(url: string, options: SheetsOptions): Promise<Attempt> {
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis)
  let response: Response
  try {
    // No cookies or referrer: the sheet must be public, and nothing about the user is sent.
    response = await doFetch(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'follow',
      ...(options.signal ? { signal: options.signal } : {}),
    })
  } catch (error) {
    if (options.signal?.aborted) throw error
    // A private sheet redirects to a login page without CORS headers, which fails like this.
    return {
      ok: false,
      network: true,
      error: new ImportError('sheets-network', 'Google Sheets could not be reached.'),
    }
  }
  const type = response.headers.get('content-type') ?? ''
  if (
    response.status === 401 ||
    response.status === 403 ||
    isLogin(response.url) ||
    (response.ok && type.includes('text/html'))
  ) {
    return {
      ok: false,
      network: false,
      error: new ImportError('sheets-not-public', NOT_PUBLIC_MESSAGE),
    }
  }
  if (response.status === 404) {
    return {
      ok: false,
      network: false,
      error: new ImportError('sheets-not-found', 'This sheet does not exist. Check the link.'),
    }
  }
  if (response.status === 400) {
    return {
      ok: false,
      network: false,
      error: new ImportError(
        'sheets-not-found',
        'This tab of the sheet was not found. Copy the link again from the tab you want.',
      ),
    }
  }
  if (!response.ok) {
    return {
      ok: false,
      network: false,
      error: new ImportError(
        'sheets-network',
        `Google Sheets answered with an error (${response.status}).`,
      ),
    }
  }
  const length = Number(response.headers.get('content-length') ?? 0)
  if (length > MAX_FILE_BYTES) throw tooLarge()
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length > MAX_FILE_BYTES) throw tooLarge()
  return { ok: true, bytes }
}

const tooLarge = () =>
  new ImportError('too-large', 'The sheet is larger than 20 MB. Split it into smaller lists.')

/**
 * P5.3: reads a public Google Sheet as CSV from the browser. Tries the export endpoint, then
 * gviz when the first fails at the network level (CORS). When every try fails that way the
 * sheet is most likely private, so the error says how to share it.
 */
export async function fetchGoogleSheet(
  link: string,
  options: SheetsOptions = {},
): Promise<ImportResult> {
  const ref = parseSheetsUrl(link)
  if (!ref) {
    throw new ImportError(
      'sheets-url',
      'This is not a Google Sheets link. Copy the link from the address bar.',
    )
  }
  let last: Attempt | null = null
  for (const url of csvUrls(ref)) {
    last = await attempt(url, options)
    if (last.ok) break
    if (!last.network) throw last.error
  }
  if (!last || !last.ok) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    throw offline
      ? new ImportError('sheets-network', 'You are offline. Connect to the internet and try again.')
      : new ImportError(
          'sheets-not-public',
          `${NOT_PUBLIC_MESSAGE} If it is already public, check your connection.`,
        )
  }
  const { text } = decodeText(last.bytes)
  const result = parseDelimitedText(text, 'sheet', {
    ...(options.hasHeader === undefined ? {} : { hasHeader: options.hasHeader }),
  })
  return { table: result.table, meta: { ...result.meta, encoding: 'utf-8', url: sheetUrl(ref) } }
}
