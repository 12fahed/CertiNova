export type FontFormatCheck =
  | { readonly ok: true; readonly flavor: 'truetype' | 'cff' }
  | { readonly ok: false; readonly reason: string }

const REQUIRED_TABLES = ['cmap', 'head', 'hhea', 'hmtx', 'maxp']

/** Accepts a single TrueType or OpenType (CFF) font. Rejects WOFF, WOFF2, collections and junk. */
export function checkFontData(data: Uint8Array): FontFormatCheck {
  if (data.length < 12) return { ok: false, reason: 'file too short for a font' }
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const tag = view.getUint32(0)
  const magic = String.fromCharCode(data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0)
  let flavor: 'truetype' | 'cff'
  if (tag === 0x00010000 || magic === 'true') flavor = 'truetype'
  else if (magic === 'OTTO') flavor = 'cff'
  else if (magic === 'wOFF' || magic === 'wOF2') {
    return { ok: false, reason: 'WOFF fonts are not supported, upload the TTF or OTF file' }
  } else if (magic === 'ttcf') {
    return { ok: false, reason: 'font collections (TTC) are not supported' }
  } else return { ok: false, reason: 'not a TrueType or OpenType font' }

  const numTables = view.getUint16(4)
  if (data.length < 12 + numTables * 16) return { ok: false, reason: 'truncated table directory' }
  const tables = new Set<string>()
  for (let i = 0; i < numTables; i++) {
    const at = 12 + i * 16
    const name = String.fromCharCode(...data.subarray(at, at + 4))
    const offset = view.getUint32(at + 8)
    const length = view.getUint32(at + 12)
    if (offset + length > data.length) return { ok: false, reason: `table ${name} out of bounds` }
    tables.add(name)
  }
  const missing = REQUIRED_TABLES.filter((name) => !tables.has(name))
  if (missing.length > 0) return { ok: false, reason: `missing tables: ${missing.join(', ')}` }
  if (flavor === 'truetype' && !tables.has('glyf'))
    return { ok: false, reason: 'missing glyf table' }
  if (flavor === 'cff' && !tables.has('CFF ') && !tables.has('CFF2')) {
    return { ok: false, reason: 'missing CFF table' }
  }
  return { ok: true, flavor }
}
