import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DesignDocument, LayoutResult, Result, Scene } from '@certinova/render'
import { blankDocument } from '@/lib/design/factories.ts'
import { paperSize } from '@/lib/design/paper.ts'
import { openTestDatabase, type TestDatabase } from '@/test/database.ts'
import { createAssetStore } from './asset-store.ts'
import { createScenePainter } from './scene-painter.ts'

const page = paperSize('a4', 'landscape')

function scene(tag: number): Scene {
  return {
    version: 1,
    width: tag,
    height: 100,
    background: { kind: 'color', color: '#FFFFFF' },
    ops: [],
    fonts: {},
  }
}

function fakeCanvas() {
  return {
    width: 0,
    height: 0,
    getContext: () => ({ setTransform() {}, clearRect() {} }),
  } as unknown as HTMLCanvasElement
}

describe('scene painter', () => {
  it('lays out only the newest document and paints it on the next frame', async () => {
    const pending: { doc: DesignDocument; resolve: (r: Result<LayoutResult>) => void }[] = []
    const layout = vi.fn(
      (doc: DesignDocument) =>
        new Promise<Result<LayoutResult>>((resolve) => pending.push({ doc, resolve })),
    )
    const frames: (() => void)[] = []
    const painted: number[] = []
    const painter = createScenePainter({
      service: {
        layout,
        resources: async () => ({ images: new Map(), templates: new Map(), missing: [] }),
      },
      requestFrame: (run) => frames.push(run),
      cancelFrame: () => {},
      paint: (_ctx, drawn) => void painted.push(drawn.width),
    })
    painter.setView(fakeCanvas(), {
      viewport: { zoom: 1, panX: 0, panY: 0 },
      width: 10,
      height: 10,
      dpr: 2,
    })

    const docs = [1, 2, 3].map(() => blankDocument(page))
    for (const doc of docs) painter.setDocument(doc)
    expect(layout).toHaveBeenCalledTimes(1)

    const ok = (tag: number): Result<LayoutResult> => ({
      ok: true,
      value: { scene: scene(tag), report: {} as LayoutResult['report'] },
    })
    pending[0]!.resolve(ok(1))
    await vi.waitFor(() => expect(layout).toHaveBeenCalledTimes(2))
    expect(layout.mock.calls[1]![0]).toBe(docs[2])
    pending[1]!.resolve(ok(3))
    await vi.waitFor(() => {
      for (const frame of frames.splice(0)) frame()
      expect(painted.at(-1)).toBe(3)
    })
    expect(painted).not.toContain(1)
    painter.dispose()
  })

  it('reports a failed layout and keeps going', async () => {
    const onLayout = vi.fn()
    const layout = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, code: 'qr_data_too_long', message: 'x', path: '' })
      .mockResolvedValueOnce({ ok: true, value: { scene: scene(5), report: {} } })
    const painter = createScenePainter({
      service: {
        layout,
        resources: async () => ({ images: new Map(), templates: new Map(), missing: [] }),
      },
      onLayout,
      requestFrame: (run) => {
        queueMicrotask(run)
        return 1
      },
      cancelFrame: () => {},
      paint: () => {},
    })
    painter.setDocument(blankDocument(page))
    await painter.idle()
    painter.setDocument(blankDocument(page))
    await painter.idle()
    expect(onLayout.mock.calls.map(([result]) => 'ok' in result && result.ok === false)).toEqual([
      true,
      false,
    ])
  })
})

describe('asset store', () => {
  let db: TestDatabase | null = null
  afterEach(async () => {
    await db?.close()
    db = null
  })

  it('reads workspace assets by SHA-256 and caches the bytes', async () => {
    db = await openTestDatabase()
    const workspace = await db.data.workspaces.create({ name: 'W' })
    const store = createAssetStore(db.data, () => workspace.id)
    const asset = await store.put({
      kind: 'template',
      name: 'bg.png',
      mime: 'image/png',
      bytes: new Uint8Array([1, 2, 3]),
    })
    expect(asset.sha256).toMatch(/^[0-9a-f]{64}$/)
    const bytes = vi.spyOn(db.data.assets, 'bytes')
    const first = await store.read(asset.sha256)
    expect(first).toEqual({ bytes: new Uint8Array([1, 2, 3]), mime: 'image/png' })
    await store.read(asset.sha256)
    expect(bytes).toHaveBeenCalledOnce()
    expect(await store.read('0'.repeat(64))).toBeUndefined()
  })

  it('finds assets stored by someone else after a refresh', async () => {
    db = await openTestDatabase()
    const workspace = await db.data.workspaces.create({ name: 'W' })
    const store = createAssetStore(db.data, () => workspace.id)
    const asset = await db.data.assets.create({
      workspaceId: workspace.id,
      kind: 'image',
      name: 'logo.jpg',
      mime: 'image/jpeg',
      bytes: new Uint8Array([9]),
    })
    expect((await store.read(asset.sha256))?.mime).toBe('image/jpeg')
  })
})
