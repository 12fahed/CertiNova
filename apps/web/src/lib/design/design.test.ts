import { describe, expect, it } from 'vitest'
import { MAX_PAGE_SIDE, MIN_PAGE_SIDE, parseDesign, type DesignDocument } from '@certinova/render'
import { addElementEdit, addImageEdit, type AddKind } from './add-elements.ts'
import { removeElements, setBackground, updateElement } from './commands.ts'
import { blankDocument, uniqueName } from './factories.ts'
import { containsPoint, hitTest } from './geometry.ts'
import { describePageSize, MAX_PAGE_PT, MIN_PAGE_PT, paperSize, resolvePaper } from './paper.ts'
import { roundLength, toPt } from './units.ts'
import { hideVerifyQrs } from './verify-qr.ts'

const page = paperSize('a4', 'landscape')
const HASH = 'a'.repeat(64)

function valid(doc: DesignDocument): DesignDocument {
  const parsed = parseDesign(doc)
  if (!parsed.ok) throw new Error(`${parsed.code} at ${parsed.path}: ${parsed.message}`)
  return parsed.value
}

describe('paper sizes', () => {
  it('matches the render limits', () => {
    expect(MIN_PAGE_PT).toBe(MIN_PAGE_SIDE)
    expect(MAX_PAGE_PT).toBe(MAX_PAGE_SIDE)
  })

  it('gives A4 and Letter in pt', () => {
    expect(paperSize('a4', 'landscape')).toEqual({ width: 841.89, height: 595.28 })
    expect(paperSize('letter', 'portrait')).toEqual({ width: 612, height: 792 })
  })

  it('names known sizes and falls back to mm', () => {
    expect(describePageSize({ width: 595.28, height: 841.89 })).toBe('A4 portrait')
    expect(describePageSize({ width: 792, height: 612 })).toBe('Letter landscape')
    expect(describePageSize({ width: toPt(100, 'mm'), height: toPt(50, 'mm') })).toBe('100 × 50 mm')
  })

  it('checks custom sizes against the format limits', () => {
    expect(resolvePaper({ kind: 'custom', widthMm: 200, heightMm: 100 }).ok).toBe(true)
    expect(resolvePaper({ kind: 'custom', widthMm: 10, heightMm: 100 }).ok).toBe(false)
    expect(resolvePaper({ kind: 'custom', widthMm: 6000, heightMm: 100 }).ok).toBe(false)
  })

  it('converts lengths for display', () => {
    expect(roundLength(72, 'in')).toBe(1)
    expect(roundLength(toPt(12.34, 'mm'), 'mm')).toBe(12.3)
  })
})

describe('new elements', () => {
  it('makes a valid blank design with the name field', () => {
    const doc = valid(blankDocument(page))
    expect(doc.fields).toEqual([{ key: 'name', label: 'Name', role: 'name', sample: 'Your Name' }])
    expect(doc.elements[0]).toMatchObject({ type: 'text', runs: [{ field: 'name' }] })
  })

  it.each<AddKind>(['text', 'field', 'qr-plain', 'qr-verify', 'id-date'])(
    'adds a valid %s element on the page',
    (kind) => {
      let doc = blankDocument(page)
      const edit = addElementEdit(doc, kind)
      doc = valid(edit.mutator(doc))
      const added = doc.elements.find((e) => e.id === edit.elementId)!
      expect(added.x).toBeGreaterThanOrEqual(0)
      expect(added.y + added.height).toBeLessThanOrEqual(page.height)
    },
  )

  it('adds a new field for each Field element', () => {
    let doc = blankDocument(page)
    doc = addElementEdit(doc, 'field').mutator(doc)
    doc = addElementEdit(doc, 'field').mutator(doc)
    expect(valid(doc).fields.map((f) => f.key)).toEqual(['name', 'field2', 'field3'])
  })

  it('keeps the image shape', () => {
    const doc = blankDocument(page)
    const edit = addImageEdit(doc, 'signature', HASH, { width: 400, height: 100 })
    const image = valid(edit.mutator(doc)).elements.at(-1)!
    expect(image.width / image.height).toBeCloseTo(4)
    expect(image.name).toBe('Signature')
  })

  it('numbers repeated names', () => {
    let doc = blankDocument(page)
    doc = addElementEdit(doc, 'text').mutator(doc)
    expect(uniqueName(doc, 'Text')).toBe('Text 2')
  })
})

describe('commands', () => {
  it('keeps QR codes square', () => {
    let doc = blankDocument(page)
    const edit = addElementEdit(doc, 'qr-plain')
    doc = edit.mutator(doc)
    doc = valid(updateElement(edit.elementId, { width: 50 })(doc))
    expect(doc.elements.at(-1)).toMatchObject({ width: 50, height: 50 })
  })

  it('leaves unknown IDs and other elements alone', () => {
    const doc = blankDocument(page)
    expect(updateElement('nope', { x: 1 })(doc)).toBe(doc)
    expect(removeElements([doc.elements[0]!.id])(doc).elements).toEqual([])
  })

  it('sets a background with a new page size', () => {
    const doc = blankDocument(page)
    const next = valid(
      setBackground({ kind: 'pdf', asset: HASH, page: 0 }, { width: 612, height: 792 })(doc),
    )
    expect(next.page).toEqual({
      width: 612,
      height: 792,
      background: { kind: 'pdf', asset: HASH, page: 0 },
    })
  })
})

describe('hit testing', () => {
  const box = { x: 100, y: 100, width: 200, height: 20, rotation: 0 }

  it('finds points inside a box', () => {
    expect(containsPoint(box, { x: 150, y: 110 })).toBe(true)
    expect(containsPoint(box, { x: 150, y: 140 })).toBe(false)
  })

  it('follows rotation around the centre', () => {
    const turned = { ...box, rotation: 90 }
    expect(containsPoint(turned, { x: 200, y: 170 })).toBe(true)
    expect(containsPoint(turned, { x: 290, y: 110 })).toBe(false)
  })

  it('picks the top visible, unlocked element', () => {
    let doc = blankDocument(page)
    const bottom = doc.elements[0]!
    const edit = addElementEdit(doc, 'text')
    doc = edit.mutator(doc)
    const top = doc.elements.at(-1)!
    doc = updateElement(top.id, { x: bottom.x, y: bottom.y })(doc)
    const point = { x: bottom.x + 5, y: bottom.y + 5 }
    expect(hitTest(doc, point)).toBe(top.id)
    expect(hitTest(updateElement(top.id, { hidden: true })(doc), point)).toBe(bottom.id)
    expect(hitTest(updateElement(top.id, { locked: true })(doc), point)).toBe(bottom.id)
    expect(hitTest(doc, { x: 1, y: 1 })).toBeNull()
  })
})

describe('hideVerifyQrs', () => {
  it('hides verify codes and keeps the design valid', () => {
    let doc = blankDocument(page)
    doc = addElementEdit(doc, 'qr-verify').mutator(doc)
    doc = addElementEdit(doc, 'qr-plain').mutator(doc)
    const hidden = valid(hideVerifyQrs(doc))
    const qrs = hidden.elements.filter((e) => e.type === 'qr')
    expect(qrs.map((e) => e.hidden)).toEqual([true, false])
    expect(qrs[0]!.name).toBe('Verification QR (needs sign-in)')
  })

  it('returns the same document when there is nothing to hide', () => {
    const doc = blankDocument(page)
    expect(hideVerifyQrs(doc)).toBe(doc)
  })
})
