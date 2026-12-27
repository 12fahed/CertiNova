import { unzipSync, Unzip, UnzipPassThrough } from 'fflate'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  chooseOutputSink,
  createMemorySink,
  expectedSinkKind,
  inMemoryExportNotice,
} from './sinks.ts'
import { ZipStreamWriter } from './zip.ts'

const target = { name: 'out.zip', mime: 'application/zip', extension: 'zip' } as const

describe('ZIP stream', () => {
  it('writes entries in order, stored, as they are added', async () => {
    const writes: number[] = []
    const sink = createMemorySink(target)
    const counting = {
      write: (bytes: Uint8Array) => (writes.push(bytes.length), sink.write(bytes)),
    }
    const zip = new ZipStreamWriter(counting, new Date(2027, 2, 28))
    const files = ['b.pdf', 'a.pdf', 'प्रिया.pdf'].map((name, i) => ({
      name,
      bytes: new Uint8Array(1000 + i).fill(i + 1),
    }))
    for (const file of files) {
      const before = writes.length
      await zip.add(file.name, file.bytes)
      expect(writes.length).toBeGreaterThan(before)
    }
    await zip.finish()
    const saved = await sink.close()
    const archive = new Uint8Array(await (saved as { blob: Blob }).blob.arrayBuffer())

    const order: string[] = []
    const reader = new Unzip((entry) => {
      order.push(entry.name)
      expect(entry.compression).toBe(0)
    })
    reader.register(UnzipPassThrough)
    reader.push(archive, true)
    expect(order).toEqual(files.map((file) => file.name))
    const entries = unzipSync(archive)
    for (const file of files) expect(entries[file.name]).toEqual(file.bytes)
  })

  it('gives the same archive for the same files', async () => {
    const build = async () => {
      const sink = createMemorySink(target)
      const zip = new ZipStreamWriter(sink, new Date(2027, 2, 28))
      await zip.add('a.pdf', new Uint8Array([1, 2, 3]))
      await zip.finish()
      const saved = await sink.close()
      return new Uint8Array(await (saved as { blob: Blob }).blob.arrayBuffer())
    }
    expect(await build()).toEqual(await build())
  })
})

describe('memory sink', () => {
  it('folds large outputs into Blobs and keeps the bytes in order', async () => {
    const sink = createMemorySink(target)
    const chunk = new Uint8Array(6 * 1024 * 1024)
    for (let i = 0; i < 4; i++) await sink.write(chunk.fill(i).slice())
    const saved = await sink.close()
    expect(saved.kind).toBe('memory')
    const blob = (saved as { blob: Blob }).blob
    expect(blob.size).toBe(24 * 1024 * 1024)
    expect(blob.type).toBe('application/zip')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect([0, 1, 2, 3].map((i) => bytes[i * chunk.length])).toEqual([0, 1, 2, 3])
    await expect(sink.write(chunk)).rejects.toThrow()
  })

  it('notices only large in-memory exports', () => {
    expect(inMemoryExportNotice(2001, 'memory')).toBe(true)
    expect(inMemoryExportNotice(2000, 'memory')).toBe(false)
    expect(inMemoryExportNotice(50_000, 'file')).toBe(false)
  })
})

describe('file sink', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stubPicker(result: 'pick' | 'cancel') {
    const written: number[] = []
    const writable = {
      write: vi.fn(async (bytes: Uint8Array) => void written.push(bytes.length)),
      close: vi.fn(async () => undefined),
      abort: vi.fn(async () => undefined),
    }
    const handle = { name: 'Chosen.zip', createWritable: async () => writable, remove: vi.fn() }
    const picker = vi.fn(async () => {
      if (result === 'cancel') throw new DOMException('closed', 'AbortError')
      return handle
    })
    vi.stubGlobal('showSaveFilePicker', picker)
    return { picker, writable, handle, written }
  }

  it('streams to the picked file', async () => {
    const { picker, writable, written } = stubPicker('pick')
    expect(expectedSinkKind()).toBe('file')
    const sink = (await chooseOutputSink(target))!
    expect(picker).toHaveBeenCalledWith({
      suggestedName: 'out.zip',
      types: [{ description: 'ZIP archive', accept: { 'application/zip': ['.zip'] } }],
    })
    await sink.write(new Uint8Array(3))
    expect(await sink.close()).toEqual({ kind: 'file', name: 'Chosen.zip' })
    expect(written).toEqual([3])
    expect(writable.close).toHaveBeenCalled()
  })

  it('deletes the partial file on abort', async () => {
    const { writable, handle } = stubPicker('pick')
    const sink = (await chooseOutputSink(target))!
    await sink.write(new Uint8Array(3))
    await sink.abort()
    expect(writable.abort).toHaveBeenCalled()
    expect(handle.remove).toHaveBeenCalled()
  })

  it('returns null when the dialog is closed, and memory without the API', async () => {
    stubPicker('cancel')
    expect(await chooseOutputSink(target)).toBeNull()
    vi.unstubAllGlobals()
    expect(expectedSinkKind()).toBe('memory')
    expect((await chooseOutputSink(target))?.kind).toBe('memory')
  })
})
