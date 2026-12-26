import { describe, expect, it } from 'vitest'
import { rotationAround } from '../layout/geometry.ts'
import type { Rect } from '../scene/types.ts'
import { paintScene } from './paint.ts'
import { renderToCanvas } from './png.ts'
import { pixelAt, quadrantBitmap, readPixels, type Pixels, type Rgba } from './testing/pixels.ts'
import { NO_RESOURCES, imageOp, images, qrOp, scene } from './testing/scenes.ts'

const RED: Rgba = [255, 0, 0, 255]
const GREEN: Rgba = [0, 255, 0, 255]
const BLUE: Rgba = [0, 0, 255, 255]
const YELLOW: Rgba = [255, 255, 0, 255]
const WHITE: Rgba = [255, 255, 255, 255]
const CLEAR: Rgba = [0, 0, 0, 0]

const FULL: Rect = { x: 0, y: 0, width: 40, height: 40 }
const DEST: Rect = { x: 10, y: 10, width: 80, height: 80 }

function expectColor(pixels: Pixels, x: number, y: number, color: Rgba, tolerance = 1) {
  const actual = pixelAt(pixels, x, y)
  actual.forEach((value, channel) => {
    expect(Math.abs(value - (color[channel] ?? 0)), `(${x}, ${y}) ${actual}`).toBeLessThanOrEqual(
      tolerance,
    )
  })
}

describe('images', () => {
  const quadrants = images({ q: quadrantBitmap(40, 40) })

  it('draws src into dest', () => {
    const pixels = readPixels(renderToCanvas(scene([imageOp('q', FULL, DEST)]), quadrants))
    expectColor(pixels, 30, 30, RED)
    expectColor(pixels, 70, 30, GREEN)
    expectColor(pixels, 30, 70, BLUE)
    expectColor(pixels, 70, 70, YELLOW)
    expectColor(pixels, 5, 5, WHITE)
    expectColor(pixels, 95, 50, WHITE)
  })

  it('crops with src (cover)', () => {
    const op = imageOp('q', { x: 20, y: 0, width: 20, height: 40 }, { ...DEST, x: 110, width: 40 })
    const pixels = readPixels(renderToCanvas(scene([op]), quadrants))
    expectColor(pixels, 130, 30, GREEN)
    expectColor(pixels, 130, 70, YELLOW)
  })

  it('clips to a rounded dest', () => {
    const pixels = readPixels(
      renderToCanvas(scene([imageOp('q', FULL, DEST, { radius: 40 })]), quadrants),
    )
    expectColor(pixels, 14, 14, WHITE)
    expectColor(pixels, 86, 86, WHITE)
    expectColor(pixels, 30, 30, RED)
    expectColor(pixels, 70, 70, YELLOW)
  })

  it('rotates clockwise around the box centre', () => {
    const op = imageOp('q', FULL, DEST, { transform: rotationAround(DEST, 90) })
    const pixels = readPixels(renderToCanvas(scene([op]), quadrants))
    expectColor(pixels, 30, 30, BLUE)
    expectColor(pixels, 70, 30, RED)
    expectColor(pixels, 70, 70, GREEN)
    expectColor(pixels, 30, 70, YELLOW)
  })

  it('applies opacity per fill', () => {
    const pixels = readPixels(
      renderToCanvas(scene([imageOp('q', FULL, DEST, { opacity: 0.25 })]), quadrants),
    )
    expectColor(pixels, 30, 30, [255, 191, 191, 255])
  })

  it('draws the image background contained in dest', () => {
    const background = {
      kind: 'image' as const,
      asset: 'q',
      src: FULL,
      dest: { x: 50, y: 0, width: 100, height: 100 },
    }
    const pixels = readPixels(renderToCanvas(scene([], background), quadrants))
    expectColor(pixels, 25, 50, WHITE)
    expectColor(pixels, 75, 25, RED)
    expectColor(pixels, 125, 75, YELLOW)
    expectColor(pixels, 175, 50, WHITE)
  })

  it('skips missing and closed images and paints the rest', () => {
    const closed = quadrantBitmap(40, 40)
    closed.close()
    const resources = images({ q: quadrantBitmap(40, 40), closed })
    const target = scene([
      imageOp('missing', FULL, DEST),
      imageOp('closed', FULL, DEST),
      imageOp('q', FULL, { ...DEST, x: 110 }),
    ])
    const pixels = readPixels(renderToCanvas(target, resources))
    expectColor(pixels, 30, 30, WHITE)
    expectColor(pixels, 130, 30, RED)
  })
})

describe('qr fills', () => {
  it('blends light and dark separately (not a group)', () => {
    const op = qrOp(
      ['1'],
      { x: 10, y: 10, width: 90, height: 90 },
      { light: '#FF0000', opacity: 0.5 },
    )
    const pixels = readPixels(renderToCanvas(scene([op]), NO_RESOURCES))
    expectColor(pixels, 20, 20, [255, 128, 128, 255], 2)
    expectColor(pixels, 55, 55, [128, 64, 64, 255], 2)
  })
})

describe('page and view', () => {
  it('fills the background colour', () => {
    const pixels = readPixels(
      renderToCanvas(scene([], { kind: 'color', color: '#123456' }), NO_RESOURCES),
    )
    expectColor(pixels, 100, 50, [0x12, 0x34, 0x56, 255])
  })

  it('composes the context transform, view and scale, and clips to the page', () => {
    const canvas = new OffscreenCanvas(500, 300)
    const ctx = canvas.getContext('2d')!
    ctx.translate(10, 0)
    const target = scene([imageOp('q', FULL, { x: 150, y: 50, width: 100, height: 100 })], {
      kind: 'color',
      color: '#000000',
    })
    paintScene(ctx, target, images({ q: quadrantBitmap(40, 40) }), {
      scale: 2,
      view: [1, 0, 0, 1, 40, 50],
    })
    const pixels = readPixels(canvas)
    // Page spans x 50–450, y 50–250 on the canvas; only the image's red quadrant is on it.
    expectColor(pixels, 45, 100, CLEAR)
    expectColor(pixels, 55, 100, [0, 0, 0, 255])
    expectColor(pixels, 360, 160, RED)
    expectColor(pixels, 445, 245, RED)
    expectColor(pixels, 455, 245, CLEAR)
    expectColor(pixels, 445, 255, CLEAR)
    expect(ctx.getTransform().e).toBe(10)
    expect(ctx.globalAlpha).toBe(1)
  })
})
