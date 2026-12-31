import { checkFontData } from '@certinova/render'
import { detectPlatform, type Platform } from '@/lib/capabilities.ts'
import { formatBytes } from '@/lib/format.ts'

/**
 * Uploaded and installed fonts: 10 MB on the web, like templates and images; 40 MB on desktop,
 * where CJK fonts (about 15 MB each) come from the computer. Assets stay under 50 MB.
 */
export function maxFontBytes(platform: Platform): number {
  return platform === 'desktop' ? 40_000_000 : 10_000_000
}

export const MAX_FONT_BYTES = maxFontBytes(detectPlatform())
export const FONT_ACCEPT =
  '.ttf,.otf,font/ttf,font/otf,application/x-font-ttf,application/font-sfnt'

function tables(bytes: Uint8Array): Map<string, { offset: number; length: number }> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const result = new Map<string, { offset: number; length: number }>()
  if (bytes.length < 12) return result
  const count = view.getUint16(4)
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16
    if (at + 16 > bytes.length) break
    const tag = String.fromCharCode(...bytes.subarray(at, at + 4))
    result.set(tag, { offset: view.getUint32(at + 8), length: view.getUint32(at + 12) })
  }
  return result
}

function decodeUtf16(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i + 1 < bytes.length; i += 2)
    text += String.fromCharCode((bytes[i]! << 8) | bytes[i + 1]!)
  return text
}

/**
 * The font's full name (name ID 4), else its family (ID 16, then 1), from the `name` table.
 * Windows Unicode English records are preferred. Null when there is none.
 */
export function readFontName(bytes: Uint8Array): string | null {
  const table = tables(bytes).get('name')
  if (!table || table.offset + 6 > bytes.length) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const base = table.offset
  const count = view.getUint16(base + 2)
  const storage = base + view.getUint16(base + 4)
  const found: { nameId: number; score: number; text: string }[] = []
  for (let i = 0; i < count; i++) {
    const at = base + 6 + i * 12
    if (at + 12 > bytes.length) break
    const platform = view.getUint16(at)
    const encoding = view.getUint16(at + 2)
    const language = view.getUint16(at + 4)
    const nameId = view.getUint16(at + 6)
    const length = view.getUint16(at + 8)
    const offset = view.getUint16(at + 10)
    if (![1, 4, 16].includes(nameId)) continue
    const start = storage + offset
    if (start + length > bytes.length) continue
    const raw = bytes.subarray(start, start + length)
    let text: string
    let score: number
    if (platform === 3 || platform === 0) {
      text = decodeUtf16(raw)
      score = platform === 3 && language === 0x409 ? 3 : 2
    } else if (platform === 1 && encoding === 0) {
      text = new TextDecoder('latin1').decode(raw)
      score = language === 0 ? 1 : 0
    } else continue
    text = text.replace(/\0/g, '').trim()
    if (text) found.push({ nameId, score, text })
  }
  for (const nameId of [4, 16, 1]) {
    const best = found.filter((f) => f.nameId === nameId).sort((a, b) => b.score - a.score)[0]
    if (best) return best.text.slice(0, 200)
  }
  return null
}

export type PreparedFont =
  | {
      readonly ok: true
      readonly name: string
      readonly mime: 'font/ttf' | 'font/otf'
      readonly bytes: Uint8Array
    }
  | { readonly ok: false; readonly message: string }

/** Checks an uploaded font before it is stored: size, a single TTF or OTF, and PDF embedding. */
export function prepareFontBytes(
  fileName: string,
  bytes: Uint8Array,
  maxBytes = MAX_FONT_BYTES,
): PreparedFont {
  if (bytes.length === 0) return { ok: false, message: `“${fileName}” is empty.` }
  if (bytes.length > maxBytes) return tooLarge(fileName, bytes.length, maxBytes)
  const check = checkFontData(bytes)
  if (!check.ok) return { ok: false, message: `“${fileName}” can't be used: ${check.reason}.` }
  if (tables(bytes).has('CFF2')) {
    return {
      ok: false,
      message: `“${fileName}” is a variable OpenType (CFF2) font, which PDFs can't embed. Upload the TTF version.`,
    }
  }
  const name = readFontName(bytes) ?? fileName.replace(/\.(ttf|otf)$/i, '')
  return { ok: true, name, mime: check.flavor === 'cff' ? 'font/otf' : 'font/ttf', bytes }
}

function tooLarge(fileName: string, size: number, maxBytes: number): PreparedFont {
  return {
    ok: false,
    message: `“${fileName}” is ${formatBytes(size)}. Fonts can be up to ${formatBytes(maxBytes)}.`,
  }
}

export async function prepareFontFile(
  file: File,
  maxBytes = MAX_FONT_BYTES,
): Promise<PreparedFont> {
  if (file.size > maxBytes) return tooLarge(file.name, file.size, maxBytes)
  return prepareFontBytes(file.name, new Uint8Array(await file.arrayBuffer()), maxBytes)
}
