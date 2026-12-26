import { strToU8, zipSync } from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import { createPhotoIndex, matchPhotos, photoStem } from './photo-match.ts'
import { isIgnoredPath, readPhotoFolder, readPhotoZip, type FolderFile } from './photo-files.ts'
import { fitInside, photoInput, preparePhotos, type PhotoCodec } from './photos.ts'

const HEADS = {
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  jpeg: [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0],
  webp: [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50],
}

/** A fake image: a real signature, then width and height for the mock codec. */
function image(format: keyof typeof HEADS, width: number, height: number): Uint8Array {
  const head = HEADS[format]
  const out = new Uint8Array(head.length + 4)
  out.set(head)
  new DataView(out.buffer).setUint16(head.length, width)
  new DataView(out.buffer).setUint16(head.length + 2, height)
  return out
}

function size(bytes: Uint8Array) {
  const offset = bytes[0] === 0x52 ? 12 : 8
  const view = new DataView(bytes.buffer, bytes.byteOffset)
  return { width: view.getUint16(offset), height: view.getUint16(offset + 2) }
}

function mockCodec() {
  const codec = {
    decode: vi.fn(async (bytes: Uint8Array) => ({ ...size(bytes), close: vi.fn() })),
    encodePng: vi.fn(async (img: { width: number; height: number }) =>
      image('png', img.width, img.height),
    ),
    encode: vi.fn(async (_img: unknown, width: number, height: number, mime: string) =>
      image(mime === 'image/jpeg' ? 'jpeg' : 'png', width, height),
    ),
  }
  return codec as typeof codec & PhotoCodec
}

describe('readPhotoZip', () => {
  it('keeps images from nested folders and skips folders, macOS files and non-images', () => {
    const zip = zipSync({
      'photos/': new Uint8Array(),
      'photos/a/Priya.JPG': image('jpeg', 10, 10),
      'photos/b/rahul.webp': image('webp', 10, 10),
      'photos/b/asha.png': image('png', 10, 10),
      '__MACOSX/photos/a/._Priya.JPG': image('jpeg', 1, 1),
      'photos/.DS_Store': strToU8('x'),
      'photos/Thumbs.db': strToU8('x'),
      'photos/readme.txt': strToU8('hello'),
      'photos/fake.jpg': strToU8('not really'),
    })
    const { files, skipped } = readPhotoZip(zip)
    expect(files.map((f) => [f.path, f.format])).toEqual([
      ['photos/a/Priya.JPG', 'jpeg'],
      ['photos/b/asha.png', 'png'],
      ['photos/b/rahul.webp', 'webp'],
    ])
    expect(skipped).toEqual([
      { path: 'photos/fake.jpg', reason: 'not-image' },
      { path: 'photos/readme.txt', reason: 'not-image' },
    ])
  })

  it('skips a file that unpacks too large without unpacking it', () => {
    // 16 MB of zeros compresses to a few KB: a small zip bomb.
    const zip = zipSync({ 'bomb.png': new Uint8Array(16_000_000), 'ok.png': image('png', 5, 5) })
    expect(zip.length).toBeLessThan(100_000)
    const { files, skipped } = readPhotoZip(zip)
    expect(files.map((f) => f.path)).toEqual(['ok.png'])
    expect(skipped).toEqual([{ path: 'bomb.png', reason: 'too-large' }])
  })

  it('stops at the total size and entry limits', () => {
    const zip = zipSync({
      'a.png': new Uint8Array(900),
      'b.png': new Uint8Array(900),
      'c.png': new Uint8Array(900),
    })
    const limits = { maxFileBytes: 1000, maxTotalBytes: 1500, maxEntries: 10 }
    expect(() => readPhotoZip(zip, limits)).toThrow(
      expect.objectContaining({ code: 'photos-too-large' }),
    )
    expect(() => readPhotoZip(zip, { ...limits, maxTotalBytes: 10_000, maxEntries: 2 })).toThrow(
      expect.objectContaining({ code: 'photos-too-many' }),
    )
    expect(() => readPhotoZip(strToU8('not a zip'))).toThrow(
      expect.objectContaining({ code: 'photos-unreadable' }),
    )
  })
})

describe('readPhotoFolder', () => {
  const file = (path: string, bytes: Uint8Array): FolderFile => ({
    name: path.split('/').at(-1)!,
    size: bytes.length,
    webkitRelativePath: path,
    arrayBuffer: async () => bytes.slice().buffer,
  })

  it('reads images from a picked folder with the same filters', async () => {
    const { files, skipped } = await readPhotoFolder([
      file('class/b/Rahul.png', image('png', 4, 4)),
      file('class/a/priya.jpg', image('jpeg', 4, 4)),
      file('class/.hidden.jpg', image('jpeg', 4, 4)),
      file('class/notes.txt', strToU8('x')),
      { ...file('class/huge.jpg', image('jpeg', 4, 4)), size: 16_000_000 },
    ])
    expect(files.map((f) => f.path)).toEqual(['class/a/priya.jpg', 'class/b/Rahul.png'])
    expect(skipped).toEqual([
      { path: 'class/huge.jpg', reason: 'too-large' },
      { path: 'class/notes.txt', reason: 'not-image' },
    ])
  })

  it('knows which paths are not photos', () => {
    expect(isIgnoredPath('a/__MACOSX/b.jpg')).toBe(true)
    expect(isIgnoredPath('a/.git/x.png')).toBe(true)
    expect(isIgnoredPath('a/b/')).toBe(true)
    expect(isIgnoredPath('a/b.jpg')).toBe(false)
  })
})

describe('preparePhotos', () => {
  it('keeps small photos, converts WebP to PNG and scales large ones down', async () => {
    const codec = mockCodec()
    const progress = vi.fn()
    const { photos, failed } = await preparePhotos(
      [
        { path: 'a/priya.jpg', format: 'jpeg', bytes: image('jpeg', 800, 600) },
        { path: 'b/Rahul.webp', format: 'webp', bytes: image('webp', 400, 400) },
        { path: 'big.jpg', format: 'jpeg', bytes: image('jpeg', 4000, 3000) },
        { path: 'tall.png', format: 'png', bytes: image('png', 1000, 3200) },
        { path: 'broken.png', format: 'png', bytes: image('png', 0, 0) },
      ],
      { codec, onProgress: progress },
    )
    expect(
      photos.map(({ fileName, mime, width, height, resized }) => ({
        fileName,
        mime,
        width,
        height,
        resized,
      })),
    ).toEqual([
      { fileName: 'priya.jpg', mime: 'image/jpeg', width: 800, height: 600, resized: false },
      { fileName: 'Rahul.png', mime: 'image/png', width: 400, height: 400, resized: false },
      { fileName: 'big.jpg', mime: 'image/jpeg', width: 1600, height: 1200, resized: true },
      { fileName: 'tall.png', mime: 'image/png', width: 500, height: 1600, resized: true },
    ])
    expect(photos[0]!.bytes).toEqual(image('jpeg', 800, 600))
    expect(codec.encode).toHaveBeenCalledWith(expect.anything(), 1600, 1200, 'image/jpeg', 0.9)
    expect(failed).toEqual([{ path: 'broken.png', reason: 'unreadable' }])
    expect(progress).toHaveBeenLastCalledWith(5, 5)
    expect(Object.keys(photoInput(photos[2]!)).sort()).toEqual([
      'bytes',
      'fileName',
      'height',
      'mime',
      'width',
    ])
  })

  it('fits sizes inside the long side', () => {
    expect(fitInside(3200, 1600, 1600)).toEqual({ width: 1600, height: 800, scaled: true })
    expect(fitInside(1600, 900, 1600)).toEqual({ width: 1600, height: 900, scaled: false })
  })
})

describe('matching photos to rows', () => {
  const photos = [
    { fileName: 'Priya.JPG' },
    { fileName: 'rahul.png' },
    { fileName: 'asha.png' },
    { fileName: 'asha.jpg' },
    { fileName: 'प्रिया.png' },
    { fileName: 'unused.png' },
  ]

  it('matches by file name, then by name without extension', () => {
    const index = createPhotoIndex(photos)
    expect(index.lookup('priya.jpg')).toEqual({ kind: 'match', photo: photos[0] })
    expect(index.lookup('C:\\Photos\\PRIYA.jpg')).toEqual({ kind: 'match', photo: photos[0] })
    expect(index.lookup('rahul')).toEqual({ kind: 'match', photo: photos[1] })
    expect(index.lookup('rahul.webp')).toEqual({ kind: 'match', photo: photos[1] })
    expect(index.lookup('asha.png')).toEqual({ kind: 'match', photo: photos[2] })
    expect(index.lookup('asha').kind).toBe('ambiguous')
    expect(index.lookup('प्रिया'.normalize('NFD'))).toEqual({ kind: 'match', photo: photos[4] })
    expect(index.lookup('')).toEqual({ kind: 'none' })
    expect(index.has('nobody.jpg')).toBe(false)
    expect(photoStem('a/B.Photo.PNG')).toBe('b.photo')
  })

  it('reports matched rows, rows without a photo, unused files and ambiguous names', () => {
    const report = matchPhotos(['priya.jpg', 'rahul', '', 'asha', 'nobody.png', 'ASHA'], photos)
    expect(report.matched).toBe(2)
    expect(report.byRow).toEqual([photos[0], photos[1], null, null, null, null])
    expect(report.rowsWithoutPhoto).toEqual([2, 3, 4, 5])
    expect(report.unmatchedFiles.map((p) => p.fileName)).toEqual([
      'asha.png',
      'asha.jpg',
      'प्रिया.png',
      'unused.png',
    ])
    expect(report.ambiguous).toEqual([
      { value: 'asha', rows: [3, 5], photos: [photos[2], photos[3]] },
    ])
  })
})
