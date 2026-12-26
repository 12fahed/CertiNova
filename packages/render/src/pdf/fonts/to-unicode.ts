import { hex4, utf16Hex } from '../content.ts'

const CHUNK = 100

/** A ToUnicode CMap for two-byte CIDs. `texts[cid]` is the text of that CID; '' is left out. */
export function toUnicodeCMap(texts: readonly string[]): string {
  const entries: string[] = []
  texts.forEach((text, cid) => {
    if (text) entries.push(`<${hex4(cid)}> <${utf16Hex(text)}>`)
  })
  const chunks: string[] = []
  for (let i = 0; i < entries.length; i += CHUNK) {
    const slice = entries.slice(i, i + CHUNK)
    chunks.push(`${slice.length} beginbfchar\n${slice.join('\n')}\nendbfchar`)
  }
  return [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
    ...chunks,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n')
}
