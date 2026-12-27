/// <reference types="node" />
// Fixtures for the generate tests (Node): a small design, in-process threads, fake PNGs.
import { crc32, deflateSync } from 'node:zlib'
import { createNodeFontSource } from '@certinova/fonts/node'
import { loadHarfBuzzShaper, type DesignDocument, type Shaper } from '@certinova/render'
import { embedInPng } from '@certinova/render/record'
import { box, font, photo, text, verifyQr } from '@/starters/elements.ts'
import type { AssetSource } from './assets.ts'
import type { PoolFactory } from './generate.ts'
import { createThreadHandler } from './handler.ts'
import { createThreadPool, handlerPort } from './pool.ts'
import { defaultPainters, createThreadRenderer, type PainterLoaders } from './renderer.ts'
import type { GenerateRow } from './job.ts'

let shaper: Promise<Shaper> | undefined
export const testShaper = () => (shaper ??= loadHarfBuzzShaper())

const INK = '#1F2937'

export function testDesign(options: { photo?: boolean; verifyQr?: boolean } = {}): DesignDocument {
  return {
    format: 'certinova.design',
    v: 1,
    page: { width: 300, height: 200, background: { kind: 'color', color: '#FFFFFF' } },
    fields: [
      { key: 'name', label: 'Name', role: 'name', sample: 'Ada Lovelace' },
      { key: 'course', label: 'Course', sample: 'Computing' },
      ...(options.photo ? [{ key: 'photo', label: 'Photo', sample: '' }] : []),
    ],
    elements: [
      text('name', 'Name', box(20, 20, 200, 40), [{ field: 'name' }], {
        font: font('inter', 600),
        size: 20,
        color: INK,
      }),
      text('course', 'Course', box(20, 70, 200, 24), [{ field: 'course' }], {
        font: font('inter'),
        size: 12,
        color: INK,
      }),
      text('id', 'Short ID', box(20, 100, 200, 16), [{ system: 'short-id' }], {
        font: font('inter'),
        size: 8,
        color: INK,
      }),
      ...(options.verifyQr === false ? [] : [verifyQr('qr', box(220, 110, 72, 72), INK, null)]),
      ...(options.photo ? [photo('photo', 'photo', box(230, 20, 50, 50), 0)] : []),
    ],
  }
}

export function testRows(count: number, extra: (i: number) => Record<string, string> = () => ({})) {
  return Array.from({ length: count }, (_, i): GenerateRow => ({
    number: i + 1,
    values: { name: `Person ${i + 1}`, course: 'Computing', ...extra(i) },
  }))
}

/** A small valid RGB PNG, so painters and decoders accept it. */
export function testPng(seed = 0, size = 8): Uint8Array {
  const rows: number[] = []
  for (let y = 0; y < size; y++) {
    rows.push(0)
    for (let x = 0; x < size; x++) rows.push((seed * 37 + x * 20) & 255, (y * 20) & 255, 120)
  }
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
    const out = Buffer.alloc(body.length + 8)
    out.writeUInt32BE(data.length, 0)
    body.copy(out, 4)
    out.writeUInt32BE(crc32(body), body.length + 4)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header.set([8, 2, 0, 0, 0], 8)
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(Buffer.from(rows))),
      chunk('IEND', new Uint8Array()),
    ]),
  )
}

/** Node has no OffscreenCanvas: "paints" a PNG whose pixels depend on the scene. */
export const fakePngPainters: PainterLoaders = {
  pdf: defaultPainters.pdf,
  async png() {
    return {
      async render(scene, scale, recordUrl) {
        const png = testPng(JSON.stringify(scene).length + scale)
        return recordUrl ? embedInPng(png, recordUrl) : png
      },
      dispose: async () => undefined,
    }
  },
}

export function testThread() {
  return handlerPort(
    createThreadHandler(
      createThreadRenderer({
        fonts: createNodeFontSource(),
        shaper: testShaper,
        painters: fakePngPainters,
      }),
    ),
  )
}

export function testPool(size = 2): PoolFactory {
  return (context) => createThreadPool({ size, open: testThread, context, log: () => undefined })
}

export function memoryAssets(
  files: Record<string, { bytes: Uint8Array; mime: string }> = {},
  photos: Record<string, { asset: string; width: number; height: number }> = {},
): AssetSource {
  return {
    read: async (key) => files[key],
    imageSize: async () => undefined,
    photo: (value) => photos[value],
  }
}
