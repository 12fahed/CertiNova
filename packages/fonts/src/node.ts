import { readFile } from 'node:fs/promises'
import { createFontSource } from './source.ts'
import type { BundledFontFile, FontSource } from './types.ts'
import { fontFileUrl } from './urls.ts'

export async function readFontFile(file: BundledFontFile): Promise<Uint8Array> {
  return new Uint8Array(await readFile(fontFileUrl(file)))
}

/** FontSource for Node: reads the bundled files from disk. */
export function createNodeFontSource(): FontSource {
  return createFontSource(readFontFile)
}
