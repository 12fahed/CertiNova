import jsQR from 'jsqr'
import { describe, expect, it } from 'vitest'
import type { QrElement } from '../design/types.ts'
import { RenderErrorCode } from '../errors.ts'
import type { QrOp } from '../scene/types.ts'
import { design } from '../testing/fixtures.ts'
import { layoutOk, testEngine } from '../testing/engine.ts'
import { QR_QUIET_ZONE, SAMPLE_VERIFY_URL, qrMatrix } from './qr.ts'

function qr(overrides: Partial<QrElement> = {}): QrElement {
  return {
    id: 'q1',
    name: 'QR',
    type: 'qr',
    kind: 'verify',
    x: 700,
    y: 470,
    width: 90,
    height: 90,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    dark: '#141413',
    light: '#FFFFFF',
    ...overrides,
  }
}

// Rasterises a matrix with its quiet zone, one pixel per module times `scale`.
function decode(matrix: readonly string[], scale = 4): string | undefined {
  const n = matrix.length + QR_QUIET_ZONE * 2
  const size = n * scale
  const data = new Uint8ClampedArray(size * size * 4).fill(255)
  matrix.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== '1') continue
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const offset =
            (((y + QR_QUIET_ZONE) * scale + dy) * size + (x + QR_QUIET_ZONE) * scale + dx) * 4
          data.fill(0, offset, offset + 3)
        }
      }
    }
  })
  return jsQR(data, size, size)?.data
}

describe('qrMatrix', () => {
  it('encodes at level M: sizes follow the QR version for the payload length', () => {
    expect(qrMatrix('https://example.org')).toHaveLength(25)
    expect(qrMatrix('x'.repeat(100))).toHaveLength(41)
    expect(qrMatrix(SAMPLE_VERIFY_URL)).toHaveLength(61)
    expect(qrMatrix('x'.repeat(1200))).toHaveLength(133)
    for (const row of qrMatrix('abc')) expect(row).toMatch(/^[01]{21}$/)
  })

  it('round-trips through a QR reader', () => {
    expect(decode(qrMatrix(SAMPLE_VERIFY_URL))).toBe(SAMPLE_VERIFY_URL)
    expect(decode(qrMatrix('प्रिया शर्मा, Data Science'))).toBe('प्रिया शर्मा, Data Science')
  })

  it('fails with a code when the payload is too long for any version', () => {
    expect(() => qrMatrix('x'.repeat(3000))).toThrow(
      expect.objectContaining({ code: RenderErrorCode.QrDataTooLong }),
    )
  })
})

describe('QR layout', () => {
  it('draws the sample URL in sample mode with the quiet zone inside the box', async () => {
    const { scene } = await layoutOk(await testEngine(), {
      design: design([qr()]),
      row: {},
      sample: true,
    })
    const op = scene.ops[0] as QrOp
    expect(op.kind).toBe('qr')
    expect(op.matrix).toEqual(qrMatrix(SAMPLE_VERIFY_URL))
    expect(op.box).toEqual({ x: 700, y: 470, width: 90, height: 90 })
    expect(op.moduleSize).toBeCloseTo(90 / (61 + 2 * QR_QUIET_ZONE), 9)
    expect(op.x).toBeCloseTo(700 + QR_QUIET_ZONE * op.moduleSize, 3)
    expect(op.x + 61 * op.moduleSize).toBeCloseTo(790 - QR_QUIET_ZONE * op.moduleSize, 3)
  })

  it('draws the caller URL when issuing and fails without one', async () => {
    const engine = await testEngine()
    const url = 'https://verify.example/#abc.def'
    const { scene } = await layoutOk(engine, { design: design([qr()]), row: {}, verifyUrl: url })
    expect((scene.ops[0] as QrOp).matrix).toEqual(qrMatrix(url))
    const missing = await engine.layout({
      design: design([qr()]),
      row: {},
      system: { shortId: 'x', issueDate: new Date() },
    })
    expect(missing).toMatchObject({ ok: false, code: RenderErrorCode.VerifyUrlMissing })
  })

  it('draws plain codes from resolved runs and skips empty ones', async () => {
    const engine = await testEngine()
    const element = qr({
      kind: 'plain',
      runs: [{ text: 'Course: ' }, { field: 'course' }],
      light: null,
    })
    const { scene } = await layoutOk(engine, {
      design: design([element]),
      row: { course: 'Data Science' },
    })
    expect((scene.ops[0] as QrOp).matrix).toEqual(qrMatrix('Course: Data Science'))
    expect((scene.ops[0] as QrOp).light).toBeNull()
    const empty = qr({ kind: 'plain', runs: [{ field: 'course' }] })
    expect((await layoutOk(engine, { design: design([empty]), row: {} })).scene.ops).toEqual([])
  })

  it('skips hidden elements', async () => {
    const { scene } = await layoutOk(await testEngine(), {
      design: design([qr({ hidden: true })]),
      row: {},
    })
    expect(scene.ops).toEqual([])
  })
})
