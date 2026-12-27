/// <reference types="node" />
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createFontSource } from '@certinova/fonts'
import type { PoolFactory } from '@/lib/generate/index.ts'
import { createThreadHandler } from '@/lib/generate/handler.ts'
import { createThreadPool, handlerPort } from '@/lib/generate/pool.ts'
import { createThreadRenderer } from '@/lib/generate/renderer.ts'
import { fakePngPainters, testShaper } from '@/lib/generate/testing.ts'

// Under happy-dom, Vite rewrites `new URL(file, import.meta.url)` to an http URL, so the Node
// font source cannot read bundled fonts. This one reads them from the package by path.
const FILES = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../packages/fonts/files')

const fonts = createFontSource(
  async (file) => new Uint8Array(await readFile(resolve(FILES, file.path))),
)

/** In-process drawing threads for component tests that run in happy-dom. */
export function domTestPool(size = 2): PoolFactory {
  return (context) =>
    createThreadPool({
      size,
      context,
      log: () => undefined,
      open: () =>
        handlerPort(
          createThreadHandler(
            createThreadRenderer({ fonts, shaper: testShaper, painters: fakePngPainters }),
          ),
        ),
    })
}
