import { describe, expect, it } from 'vitest'
import { RenderErrorCode } from '../errors.ts'
import { HASH_A } from '../testing/fixtures.ts'
import { parseDesign } from './parse.ts'

// The example from FORMAT.md, with a full hash in place of "9f2c…".
function example(): Record<string, unknown> {
  return {
    format: 'certinova.design',
    v: 1,
    page: { width: 841.89, height: 595.28, background: { kind: 'pdf', asset: HASH_A, page: 0 } },
    fields: [
      { key: 'name', label: 'Name', role: 'name', sample: 'प्रिया शर्मा' },
      { key: 'course', label: 'Course', sample: 'Data Science' },
    ],
    elements: [
      {
        id: 'e1',
        name: 'Name',
        type: 'text',
        x: 120,
        y: 250,
        width: 600,
        height: 60,
        rotation: 0,
        opacity: 1,
        locked: false,
        hidden: false,
        runs: [{ field: 'name' }],
        style: {
          font: { family: 'bundled:source-serif-4', weight: 600, italic: false },
          size: 40,
          color: '#141413',
          lineHeight: 1.2,
          letterSpacing: 0,
          transform: 'none',
        },
        align: 'center',
        valign: 'middle',
        fit: 'shrink',
        minSize: 20,
        lang: 'hi',
      },
      {
        id: 'e2',
        name: 'Verification QR',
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
      },
    ],
  }
}

type Json = Record<string, unknown>
const el = (doc: Json, index: number) => (doc['elements'] as Json[])[index] as Json
const text = (doc: Json) => el(doc, 0)
const qr = (doc: Json) => el(doc, 1)

function rejects(mutate: (doc: Json) => void, code: string, path?: string) {
  const doc = example()
  mutate(doc)
  const result = parseDesign(doc)
  expect(result.ok).toBe(false)
  if (result.ok) return
  expect(result.code).toBe(code)
  if (path !== undefined) expect(result.path).toBe(path)
}

const image = (overrides: Json = {}): Json => ({
  id: 'img',
  name: 'Logo',
  type: 'image',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  rotation: 0,
  opacity: 1,
  locked: false,
  hidden: false,
  asset: HASH_A,
  fit: 'contain',
  ...overrides,
})

function photo(overrides: Json = {}): Json {
  const { asset: _asset, ...base } = image({ id: 'p1', type: 'photo' })
  return { ...base, field: 'photo', fit: 'cover', radius: 5, ...overrides }
}

describe('parseDesign', () => {
  it('accepts the FORMAT.md example and returns an equal document', () => {
    const result = parseDesign(example())
    expect(result).toEqual({ ok: true, value: example() })
  })

  it('accepts every element type, background and run kind', () => {
    const doc = example()
    doc['page'] = {
      width: 72,
      height: 14400,
      background: { kind: 'image', asset: HASH_A, fit: 'cover' },
    }
    ;(doc['fields'] as Json[]).push({ key: 'photo', label: 'Photo' })
    text(doc)['runs'] = [
      { text: 'Issued ', style: { color: '#AA0000', font: { weight: 700 } } },
      { system: 'issue-date', format: 'MMMM d, yyyy' },
      { system: 'short-id' },
      { field: 'course', style: { font: { family: `asset:${HASH_A}`, italic: true } } },
    ]
    text(doc)['fit'] = 'wrap'
    text(doc)['maxLines'] = 2
    text(doc)['group'] = 'g1'
    ;(doc['elements'] as Json[]).push(image(), photo(), {
      ...qr(doc),
      id: 'q2',
      kind: 'plain',
      runs: [{ field: 'course' }],
      light: null,
    })
    expect(parseDesign(doc)).toMatchObject({ ok: true })
  })

  describe('rejects', () => {
    it('non-objects and other formats or versions', () => {
      expect(parseDesign(null)).toMatchObject({ ok: false, code: RenderErrorCode.DesignNotObject })
      expect(parseDesign([])).toMatchObject({ ok: false, code: RenderErrorCode.DesignNotObject })
      rejects((d) => (d['format'] = 'other'), RenderErrorCode.DesignUnsupportedFormat)
      rejects((d) => (d['v'] = 2), RenderErrorCode.DesignUnsupportedVersion)
    })

    it('unknown keys at every level', () => {
      rejects((d) => (d['extra'] = 1), RenderErrorCode.DesignUnknownKey, '')
      rejects((d) => ((d['page'] as Json)['margin'] = 0), RenderErrorCode.DesignUnknownKey, 'page')
      rejects(
        (d) => (((d['page'] as Json)['background'] as Json)['fit'] = 'cover'),
        RenderErrorCode.DesignUnknownKey,
        'page.background',
      )
      rejects((d) => ((d['fields'] as Json[])[0]!['type'] = 'x'), RenderErrorCode.DesignUnknownKey)
      rejects((d) => (text(d)['asset'] = HASH_A), RenderErrorCode.DesignUnknownKey, 'elements[0]')
      rejects((d) => ((text(d)['style'] as Json)['weight'] = 1), RenderErrorCode.DesignUnknownKey)
      rejects(
        (d) => (((text(d)['style'] as Json)['font'] as Json)['size'] = 1),
        RenderErrorCode.DesignUnknownKey,
      )
      rejects(
        (d) => (text(d)['runs'] = [{ field: 'name', bold: true }]),
        RenderErrorCode.DesignUnknownKey,
      )
    })

    it('missing keys', () => {
      rejects((d) => delete d['fields'], RenderErrorCode.DesignMissingKey)
      rejects((d) => delete text(d)['lang'], RenderErrorCode.DesignMissingKey, 'elements[0]')
      rejects((d) => delete qr(d)['light'], RenderErrorCode.DesignMissingKey)
    })

    it('page sides outside 72 to 14,400 pt', () => {
      rejects(
        (d) => ((d['page'] as Json)['width'] = 71.9),
        RenderErrorCode.DesignOutOfRange,
        'page.width',
      )
      rejects((d) => ((d['page'] as Json)['height'] = 14401), RenderErrorCode.DesignOutOfRange)
      rejects(
        (d) => ((d['page'] as Json)['width'] = Number.NaN),
        RenderErrorCode.DesignInvalidValue,
      )
      rejects(
        (d) => (((d['page'] as Json)['background'] as Json)['page'] = 1.5),
        RenderErrorCode.DesignInvalidValue,
      )
    })

    it('values out of range', () => {
      rejects((d) => (text(d)['opacity'] = 1.1), RenderErrorCode.DesignOutOfRange)
      rejects((d) => (text(d)['width'] = 0), RenderErrorCode.DesignOutOfRange)
      rejects(
        (d) => (((text(d)['style'] as Json)['font'] as Json)['weight'] = 950),
        RenderErrorCode.DesignOutOfRange,
      )
      rejects(
        (d) => (((text(d)['style'] as Json)['font'] as Json)['weight'] = 50),
        RenderErrorCode.DesignOutOfRange,
      )
      rejects((d) => ((text(d)['style'] as Json)['size'] = 0), RenderErrorCode.DesignOutOfRange)
      rejects((d) => (text(d)['minSize'] = 41), RenderErrorCode.DesignOutOfRange)
      rejects((d) => (text(d)['align'] = 'justify'), RenderErrorCode.DesignInvalidValue)
      rejects((d) => (text(d)['lang'] = 'de'), RenderErrorCode.DesignInvalidValue)
      rejects((d) => (text(d)['locked'] = 'no'), RenderErrorCode.DesignInvalidValue)
    })

    it('maxLines outside wrap modes and non-integer maxLines', () => {
      rejects((d) => (text(d)['maxLines'] = 2), RenderErrorCode.DesignInvalidValue)
      rejects((d) => {
        text(d)['fit'] = 'wrap'
        text(d)['maxLines'] = 1.5
      }, RenderErrorCode.DesignInvalidValue)
    })

    it('limits on elements, fields and text', () => {
      rejects(
        (d) => (d['elements'] = Array.from({ length: 201 }, (_, i) => image({ id: `i${i}` }))),
        RenderErrorCode.DesignLimitExceeded,
        'elements',
      )
      rejects(
        (d) => (d['fields'] = Array.from({ length: 51 }, (_, i) => ({ key: `f${i}`, label: 'F' }))),
        RenderErrorCode.DesignLimitExceeded,
      )
      rejects(
        (d) => (text(d)['runs'] = [{ text: 'a'.repeat(1500) }, { text: 'ब'.repeat(501) }]),
        RenderErrorCode.DesignLimitExceeded,
        'elements[0].runs',
      )
      const atLimit = example()
      text(atLimit)['runs'] = [{ text: '😀'.repeat(2000) }]
      expect(parseDesign(atLimit).ok).toBe(true)
    })

    it('duplicate element ids and field keys', () => {
      rejects((d) => (qr(d)['id'] = 'e1'), RenderErrorCode.DesignDuplicateId, 'elements[1].id')
      rejects(
        (d) => (d['fields'] as Json[]).push({ key: 'course', label: 'Again' }),
        RenderErrorCode.DesignDuplicateFieldKey,
      )
    })

    it('more than one name field', () => {
      rejects(
        (d) => ((d['fields'] as Json[])[1]!['role'] = 'name'),
        RenderErrorCode.DesignMultipleNameFields,
        'fields[1]',
      )
    })

    it('runs and photos that reference unknown fields', () => {
      rejects((d) => (text(d)['runs'] = [{ field: 'grade' }]), RenderErrorCode.DesignUnknownField)
      rejects(
        (d) => (d['elements'] as Json[]).push(photo({ field: 'pic' })),
        RenderErrorCode.DesignUnknownField,
        'elements[2].field',
      )
    })

    it('runs with zero or two sources, and date formats on non-dates', () => {
      rejects((d) => (text(d)['runs'] = [{}]), RenderErrorCode.DesignInvalidValue)
      rejects(
        (d) => (text(d)['runs'] = [{ text: 'a', field: 'name' }]),
        RenderErrorCode.DesignInvalidValue,
      )
      rejects(
        (d) => (text(d)['runs'] = [{ system: 'short-id', format: 'yyyy-MM-dd' }]),
        RenderErrorCode.DesignInvalidValue,
      )
      rejects(
        (d) => (text(d)['runs'] = [{ system: 'issue-date', format: 'yyyy/MM/dd' }]),
        RenderErrorCode.DesignInvalidValue,
      )
    })

    it('QR boxes that are not square', () => {
      rejects((d) => (qr(d)['height'] = 91), RenderErrorCode.DesignQrNotSquare, 'elements[1]')
    })

    it('QR colours below 3:1 contrast or lighter than the ground', () => {
      rejects((d) => (qr(d)['dark'] = '#AAAAAA'), RenderErrorCode.DesignQrLowContrast)
      rejects((d) => {
        qr(d)['dark'] = '#CCCCCC'
        qr(d)['light'] = null
      }, RenderErrorCode.DesignQrLowContrast)
      rejects((d) => {
        qr(d)['dark'] = '#FFFFFF'
        qr(d)['light'] = '#000000'
      }, RenderErrorCode.DesignQrLowContrast)
      const ok = example()
      qr(ok)['dark'] = '#767676'
      expect(parseDesign(ok).ok).toBe(true)
    })

    it('runs on verify QR codes and plain QR codes without runs', () => {
      rejects((d) => (qr(d)['runs'] = [{ text: 'x' }]), RenderErrorCode.DesignInvalidValue)
      rejects((d) => (qr(d)['kind'] = 'plain'), RenderErrorCode.DesignMissingKey)
    })

    it('colours that are not #RRGGBB', () => {
      for (const color of ['#FFF', 'red', '#12345G', '#1234567', 'FFFFFF']) {
        rejects(
          (d) => ((text(d)['style'] as Json)['color'] = color),
          RenderErrorCode.DesignInvalidColor,
          'elements[0].style.color',
        )
      }
      rejects((d) => (qr(d)['light'] = 'white'), RenderErrorCode.DesignInvalidColor)
    })

    it('asset hashes that are not 64 lower-case hex characters', () => {
      const bg = (d: Json) => (d['page'] as Json)['background'] as Json
      for (const asset of ['9f2c…', 'a'.repeat(63), 'A'.repeat(64), 'g'.repeat(64)]) {
        rejects((d) => (bg(d)['asset'] = asset), RenderErrorCode.DesignInvalidAsset)
      }
      rejects(
        (d) => (d['elements'] as Json[]).push(image({ asset: 'x' })),
        RenderErrorCode.DesignInvalidAsset,
      )
    })

    it('font families that are not bundled or asset references', () => {
      for (const family of ['Inter', 'bundled:', 'bundled:Inter', 'asset:abc', 'system:arial']) {
        rejects(
          (d) => (((text(d)['style'] as Json)['font'] as Json)['family'] = family),
          RenderErrorCode.DesignInvalidFont,
        )
      }
    })
  })
})
