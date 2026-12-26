import { describe, expect, it } from 'vitest'
import type { ImageElement, PhotoElement } from '../design/types.ts'
import type { ImageOp } from '../scene/types.ts'
import { HASH_A, HASH_B, design, textElement } from '../testing/fixtures.ts'
import { layoutOk, testEngine } from '../testing/engine.ts'
import { fitImage } from './geometry.ts'

const box = { x: 10, y: 20, width: 100, height: 100 }
const wide = { width: 400, height: 200 }

describe('fitImage', () => {
  it('stretch fills the box with the whole image', () => {
    expect(fitImage(wide, box, 'stretch')).toEqual({
      src: { x: 0, y: 0, width: 400, height: 200 },
      dest: box,
    })
  })

  it('contain centres the whole image inside the box', () => {
    expect(fitImage(wide, box, 'contain')).toEqual({
      src: { x: 0, y: 0, width: 400, height: 200 },
      dest: { x: 10, y: 45, width: 100, height: 50 },
    })
  })

  it('cover crops the centre of the image to fill the box', () => {
    expect(fitImage(wide, box, 'cover')).toEqual({
      src: { x: 100, y: 0, width: 200, height: 200 },
      dest: box,
    })
  })
})

const image = (overrides: Partial<ImageElement> = {}): ImageElement =>
  ({
    ...textElement(),
    ...box,
    id: 'i1',
    type: 'image',
    asset: HASH_A,
    fit: 'contain',
    ...overrides,
  }) as ImageElement

const photo = (overrides: Partial<PhotoElement> = {}): PhotoElement => {
  const { asset: _asset, fit: _fit, ...rest } = image({ id: 'p1' })
  return { ...rest, type: 'photo', field: 'photo', fit: 'cover', radius: 80, ...overrides }
}

describe('image and photo layout', () => {
  it('places images by their intrinsic size and reports missing assets', async () => {
    const engine = await testEngine()
    const missing = 'f'.repeat(64)
    const { scene, report } = await layoutOk(engine, {
      design: design([image({ opacity: 0.5 }), image({ id: 'i2', asset: missing })]),
      row: {},
    })
    expect(scene.ops).toEqual([
      {
        kind: 'image',
        id: 'i1',
        transform: [1, 0, 0, 1, 0, 0],
        opacity: 0.5,
        asset: HASH_A,
        src: { x: 0, y: 0, width: 400, height: 200 },
        dest: { x: 10, y: 45, width: 100, height: 50 },
        radius: 0,
      },
    ])
    expect(report.missingAssets).toEqual([{ elementId: 'i2', asset: missing }])
  })

  it('draws the row photo with a radius clamped to a circle', async () => {
    const { scene, report } = await layoutOk(await testEngine(), {
      design: design([photo()]),
      row: { photo: 'priya.jpg' },
    })
    const op = scene.ops[0] as ImageOp
    expect(op.asset).toBe(HASH_B)
    expect(op.src).toEqual({ x: 0, y: 50, width: 300, height: 300 })
    expect(op.radius).toBe(50)
    expect(report.missingPhotos).toEqual([])
  })

  it('leaves the box empty and reports rows without a photo', async () => {
    const engine = await testEngine()
    const none = await layoutOk(engine, { design: design([photo()]), row: {} })
    expect(none.scene.ops).toEqual([])
    expect(none.report.missingPhotos).toEqual([{ elementId: 'p1', field: 'photo', value: '' }])
    const unknown = await layoutOk(engine, { design: design([photo()]), row: { photo: 'x.jpg' } })
    expect(unknown.report.missingPhotos).toEqual([
      { elementId: 'p1', field: 'photo', value: 'x.jpg' },
    ])
  })
})

describe('background and report', () => {
  it('lays out colour, image and PDF backgrounds', async () => {
    const engine = await testEngine()
    const page = (background: ReturnType<typeof design>['page']['background']) => ({
      ...design([]),
      page: { width: 800, height: 600, background },
    })
    const color = await layoutOk(engine, {
      design: page({ kind: 'color', color: '#F0F0F0' }),
      row: {},
    })
    expect(color.scene.background).toEqual({ kind: 'color', color: '#F0F0F0' })
    const pdf = await layoutOk(engine, {
      design: page({ kind: 'pdf', asset: HASH_A, page: 2 }),
      row: {},
    })
    expect(pdf.scene.background).toEqual({
      kind: 'pdf',
      asset: HASH_A,
      page: 2,
      dest: { x: 0, y: 0, width: 800, height: 600 },
    })
    const img = await layoutOk(engine, {
      design: page({ kind: 'image', asset: HASH_A, fit: 'cover' }),
      row: {},
    })
    expect(img.scene.background).toEqual({
      kind: 'image',
      asset: HASH_A,
      src: { x: 66.667, y: 0, width: 266.667, height: 200 },
      dest: { x: 0, y: 0, width: 800, height: 600 },
    })
    const lost = await layoutOk(engine, {
      design: page({ kind: 'image', asset: HASH_B, fit: 'cover' }),
      row: {},
    })
    expect(lost.scene.background).toEqual({ kind: 'color', color: '#FFFFFF' })
    expect(lost.report.missingAssets).toEqual([{ elementId: null, asset: HASH_B }])
  })

  it('returns record inputs: the name and the other non-empty fields', async () => {
    const { report } = await layoutOk(await testEngine(), {
      design: design([]),
      row: { name: 'प्रिया शर्मा', course: 'Data Science', photo: '' },
    })
    expect(report.record).toEqual({ name: 'प्रिया शर्मा', fields: { course: 'Data Science' } })
  })

  it('leaves photo fields out of the record inputs', async () => {
    const { report } = await layoutOk(await testEngine(), {
      design: design([photo()]),
      row: { name: 'Priya', course: 'Data Science', photo: 'priya.jpg' },
    })
    expect(report.record).toEqual({ name: 'Priya', fields: { course: 'Data Science' } })
  })
})
