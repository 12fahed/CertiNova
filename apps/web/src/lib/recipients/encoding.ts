export type TextEncodingName = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252'

export interface DecodedText {
  readonly text: string
  readonly encoding: TextEncodingName
  readonly bom: boolean
  /** No BOM and not valid UTF-8: Windows-1252 is a guess. */
  readonly guessed: boolean
}

const has = (bytes: Uint8Array, signature: readonly number[]): boolean =>
  signature.every((byte, i) => bytes[i] === byte)

/** UTF-16 without a BOM shows as a zero byte in every other position of ASCII text. */
function utf16WithoutBom(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const length = Math.min(bytes.length, 4096) & ~1
  if (length < 4) return null
  let evenZeros = 0
  let oddZeros = 0
  for (let i = 0; i < length; i += 2) {
    if (bytes[i] === 0) evenZeros++
    if (bytes[i + 1] === 0) oddZeros++
  }
  const pairs = length / 2
  if (oddZeros > pairs * 0.4 && evenZeros < pairs * 0.05) return 'utf-16le'
  if (evenZeros > pairs * 0.4 && oddZeros < pairs * 0.05) return 'utf-16be'
  return null
}

/**
 * Text from a CSV file: a BOM wins (UTF-8, UTF-16 LE or BE), then strict UTF-8, then
 * Windows-1252, the usual encoding of CSV files saved by Excel on Windows.
 */
export function decodeText(bytes: Uint8Array): DecodedText {
  if (has(bytes, [0xef, 0xbb, 0xbf])) {
    return {
      text: decode('utf-8', bytes.subarray(3)),
      encoding: 'utf-8',
      bom: true,
      guessed: false,
    }
  }
  if (has(bytes, [0xff, 0xfe])) {
    return {
      text: decode('utf-16le', bytes.subarray(2)),
      encoding: 'utf-16le',
      bom: true,
      guessed: false,
    }
  }
  if (has(bytes, [0xfe, 0xff])) {
    return {
      text: decode('utf-16be', bytes.subarray(2)),
      encoding: 'utf-16be',
      bom: true,
      guessed: false,
    }
  }
  const wide = utf16WithoutBom(bytes)
  if (wide) return { text: decode(wide, bytes), encoding: wide, bom: false, guessed: false }
  try {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    return { text, encoding: 'utf-8', bom: false, guessed: false }
  } catch {
    return {
      text: decode('windows-1252', bytes),
      encoding: 'windows-1252',
      bom: false,
      guessed: true,
    }
  }
}

function decode(encoding: TextEncodingName, bytes: Uint8Array): string {
  return new TextDecoder(encoding, { ignoreBOM: true }).decode(bytes)
}
