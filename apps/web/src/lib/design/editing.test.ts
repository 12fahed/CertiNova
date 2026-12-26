import { describe, expect, it } from 'vitest'
import type { DesignDocument, Element } from '@certinova/render'
import { design, NAME, openSession, qr, text, valid } from '@/test/docs.ts'
import {
  alignElements,
  arrangeUnits,
  canGroup,
  distributeElements,
  expandGroups,
  groupElements,
  moveElementsTo,
  reorderElements,
  setFlag,
  ungroupElements,
} from './arrange.ts'
import { copyElements, pasteElements } from './clipboard.ts'
import { centreOn } from './add-elements.ts'
import { createImage, createPhoto } from './factories.ts'
import {
  dateFormatOf,
  qrColourProblem,
  setDateFormat,
  setFit,
  setPhoto,
  setTextProps,
  setTextStyle,
  swapImage,
} from './element-edits.ts'
import {
  addField,
  canDeleteField,
  deleteField,
  fieldKeyFromLabel,
  fieldUsage,
  newField,
  setNameField,
  updateField,
} from './fields.ts'
import { VERIFY_QR_SIGN_IN, verifyQrGuard } from './verify-qr.ts'

const ids = (doc: DesignDocument) => doc.elements.map((e) => e.id)
const byId = (doc: DesignDocument, id: string) => doc.elements.find((e) => e.id === id)!

describe('align and distribute', () => {
  const doc = design([
    text('a', { x: 10, y: 10, width: 50, height: 20 }),
    text('b', { x: 100, y: 60, width: 80, height: 20 }),
    text('c', { x: 300, y: 120, width: 40, height: 40 }),
  ])

  it('aligns to the selection bounds', () => {
    const left = alignElements(['a', 'b'], 'left')(doc)
    expect(byId(left, 'b').x).toBe(10)
    const right = alignElements(['a', 'b'], 'right')(doc)
    expect(byId(right, 'a').x).toBe(130)
    const middle = alignElements(['a', 'b'], 'middle')(doc)
    expect(byId(middle, 'a').y).toBe(byId(middle, 'b').y)
  })

  it('aligns one layer to the page', () => {
    const centred = alignElements(['c'], 'center')(doc)
    expect(byId(centred, 'c').x).toBe(180)
    expect(byId(alignElements(['c'], 'bottom')(doc), 'c').y).toBe(260)
  })

  it('uses rotated bounds', () => {
    const turned = design([text('r', { x: 100, y: 100, width: 100, height: 20, rotation: 90 })])
    // Upright, the box spans x 140–160.
    expect(byId(alignElements(['r'], 'left')(turned), 'r').x).toBe(-40)
  })

  it('moves a whole selected group as one unit', () => {
    const grouped = design([
      text('a', { x: 0, y: 0, width: 20, height: 20, group: 'g' }),
      text('b', { x: 40, y: 0, width: 20, height: 20, group: 'g' }),
      text('c', { x: 200, y: 0, width: 20, height: 20 }),
    ])
    expect(arrangeUnits(grouped, ['a', 'b', 'c'])).toEqual([['a', 'b'], ['c']])
    const right = alignElements(['a', 'b', 'c'], 'right')(grouped)
    expect([byId(right, 'a').x, byId(right, 'b').x]).toEqual([160, 200])
  })

  it('distributes equal gaps between three or more, outer ones fixed', () => {
    const spread = distributeElements(['a', 'b', 'c'], 'horizontal')(doc)
    expect(byId(spread, 'a').x).toBe(10)
    expect(byId(spread, 'c').x).toBe(300)
    // Span 10–340 holds 170 pt of boxes: gaps of 80.
    expect(byId(spread, 'b').x).toBe(140)
    expect(distributeElements(['a', 'b'], 'horizontal')(doc)).toBe(doc)
  })
})

describe('layer order', () => {
  const doc = design(['a', 'b', 'c', 'd'].map((id) => text(id)))

  it('moves forward and backward past unselected neighbours', () => {
    expect(ids(reorderElements(['b'], 'forward')(doc))).toEqual(['a', 'c', 'b', 'd'])
    expect(ids(reorderElements(['b', 'c'], 'forward')(doc))).toEqual(['a', 'd', 'b', 'c'])
    expect(ids(reorderElements(['c'], 'backward')(doc))).toEqual(['a', 'c', 'b', 'd'])
    expect(reorderElements(['d'], 'forward')(doc)).toBe(doc)
  })

  it('moves to the front and back keeping relative order', () => {
    expect(ids(reorderElements(['c', 'a'], 'front')(doc))).toEqual(['b', 'd', 'a', 'c'])
    expect(ids(reorderElements(['d', 'b'], 'back')(doc))).toEqual(['b', 'd', 'a', 'c'])
  })

  it('drops a block at an index among the others', () => {
    expect(ids(moveElementsTo(['a'], 3)(doc))).toEqual(['b', 'c', 'd', 'a'])
    expect(ids(moveElementsTo(['c', 'd'], 0)(doc))).toEqual(['c', 'd', 'a', 'b'])
    expect(moveElementsTo(['a'], 0)(doc)).toBe(doc)
  })
})

describe('grouping', () => {
  const doc = design([
    text('a'),
    text('b'),
    text('c', { group: 'old' }),
    text('d', { group: 'old' }),
  ])

  it('needs two or more layers and a fresh group ID', () => {
    expect(canGroup(doc, ['a'])).toMatchObject({ ok: false })
    const check = canGroup(doc, ['a', 'b'])
    expect(check.ok && check.group !== 'old' && !['a', 'b', 'c', 'd'].includes(check.group)).toBe(
      true,
    )
  })

  it('groups, expands and ungroups whole groups', () => {
    const grouped = valid(groupElements(['a', 'c'], 'g')(doc))
    expect(byId(grouped, 'a').group).toBe('g')
    expect(byId(grouped, 'c').group).toBe('g')
    expect(expandGroups(grouped, ['a'])).toEqual(['a', 'c'])
    expect(expandGroups(doc, ['c'])).toEqual(['c', 'd'])
    const ungrouped = valid(ungroupElements(['d'])(doc))
    expect(ungrouped.elements.every((e) => e.group === undefined)).toBe(true)
  })

  it('sets lock and hide flags, unchanged when already set', () => {
    const locked = setFlag(['a', 'b'], 'locked', true)(doc)
    expect([byId(locked, 'a').locked, byId(locked, 'b').locked]).toEqual([true, true])
    expect(setFlag(['a'], 'hidden', false)(doc)).toBe(doc)
  })
})

describe('clipboard', () => {
  const doc = design(
    [
      text('t', { name: 'Title', runs: [{ text: 'Hi ' }, { field: 'name' }] }),
      text('g1', { name: 'One', group: 'g' }),
      text('g2', { name: 'Two', group: 'g' }),
      text('solo', { name: 'Solo', group: 'h' }),
      text('h2', { name: 'H2', group: 'h' }),
    ],
    [NAME],
  )

  it('pastes copies with new IDs, offset and unique names', () => {
    const clip = copyElements(doc, 'd1', ['t'])!
    const paste = pasteElements(doc, clip, 10)
    const next = valid(paste.mutator(doc))
    const copy = byId(next, paste.ids[0]!)
    expect(copy.id).not.toBe('t')
    expect(copy).toMatchObject({ name: 'Title 2', x: 10, y: 10 })
    expect(paste.skipped).toBe(0)
  })

  it('gives a copied group a new group ID; a lone member leaves its group', () => {
    const clip = copyElements(doc, 'd1', ['g1', 'g2', 'solo'])!
    const paste = pasteElements(doc, clip)
    const next = valid(paste.mutator(doc))
    const [one, two, solo] = paste.ids.map((id) => byId(next, id))
    expect(one!.group).toBe(two!.group)
    expect(one!.group).not.toBe('g')
    expect(solo!.group).toBeUndefined()
  })

  it('skips layers whose fields the design lacks', () => {
    const clip = copyElements(doc, 'd1', ['t', 'g1'])!
    const other = design([], [])
    const paste = pasteElements(other, clip)
    expect(paste.skipped).toBe(1)
    expect(valid(paste.mutator(other)).elements).toHaveLength(1)
  })
})

describe('fields', () => {
  const doc = design(
    [
      text('t', { runs: [{ field: 'name' }] }),
      qr('q', { runs: [{ text: 'x' }, { field: 'course' }] }),
    ],
    [NAME, { key: 'course', label: 'Course' }, { key: 'spare', label: 'Spare' }],
  )

  it('makes keys from labels, unique', () => {
    expect(fieldKeyFromLabel('Course name', [])).toBe('course_name')
    expect(fieldKeyFromLabel('Course', ['course'])).toBe('course_2')
    expect(fieldKeyFromLabel('नाम', [])).toBe('field')
    expect(fieldKeyFromLabel('Élève', [])).toBe('eleve')
  })

  it('adds, renames and changes samples without touching the key', () => {
    const field = newField(doc, '  Grade ', 'A+')
    expect(field).toEqual({ key: 'grade', label: 'Grade', sample: 'A+' })
    let next = valid(addField(field)(doc))
    next = valid(updateField('grade', { label: 'Final grade', sample: '' })(next))
    expect(next.fields.at(-1)).toEqual({ key: 'grade', label: 'Final grade' })
  })

  it('blocks deleting a used field and says where', () => {
    expect(fieldUsage(doc, 'course')).toEqual([{ elementId: 'q', name: 'q' }])
    const check = canDeleteField(doc, 'course')
    expect(check.ok).toBe(false)
    expect(!check.ok && check.reason).toMatch(/“q”/)
    expect(deleteField('course')(doc)).toBe(doc)
    expect(valid(deleteField('spare')(doc)).fields.map((f) => f.key)).toEqual(['name', 'course'])
  })

  it('keeps at most one name field', () => {
    const next = valid(setNameField('course')(doc))
    expect(next.fields.filter((f) => f.role === 'name').map((f) => f.key)).toEqual(['course'])
    expect(valid(setNameField(null)(doc)).fields.some((f) => f.role)).toBe(false)
  })
})

describe('element edits', () => {
  const doc = design([text('t', { fit: 'wrap', maxLines: 2 })])

  it('lowers the smallest size with the size', () => {
    const next = valid(setTextStyle('t', { size: 8 })(doc))
    expect(next.elements[0]).toMatchObject({ minSize: 8, style: { size: 8 } })
    expect(valid(setTextProps('t', { minSize: 50 })(doc)).elements[0]).toMatchObject({
      minSize: 20,
    })
  })

  it('drops most lines when the fit stops wrapping', () => {
    const next = valid(setFit('t', 'shrink')(doc))
    expect('maxLines' in next.elements[0]!).toBe(false)
    expect(valid(setTextProps('t', { maxLines: null })(doc)).elements[0]).not.toHaveProperty(
      'maxLines',
    )
  })

  it('sets one date format on all date runs', () => {
    const dated = design([
      text('d', { runs: [{ system: 'issue-date' }, { text: ' ' }, { system: 'short-id' }] }),
    ])
    const next = valid(setDateFormat('d', 'yyyy-MM-dd')(dated))
    expect(dateFormatOf(next.elements[0] as never)).toBe('yyyy-MM-dd')
    expect(valid(setDateFormat('d', null)(next)).elements[0]).toMatchObject({
      runs: [{ system: 'issue-date' }, { text: ' ' }, { system: 'short-id' }],
    })
  })

  it('explains QR colours scanners cannot read', () => {
    expect(qrColourProblem('#141413', '#FFFFFF')).toBeNull()
    expect(qrColourProblem('#FFFFFF', '#141413')).toMatch(/darker/)
    expect(qrColourProblem('#AAAAAA', null)).toMatch(/3:1/)
  })

  it('caps a photo radius at a circle and keeps image width on swap', () => {
    const page = { width: 400, height: 300 }
    const photo = { ...createPhoto(page, 'p', 'Photo', 'name'), x: 0, y: 0, width: 80, height: 60 }
    const image = createImage(
      page,
      'i',
      'Logo',
      'a'.repeat(64),
      { width: 2, height: 1 },
      {
        widthFraction: 0.25,
        cx: 0.5,
        cy: 0.5,
      },
    )
    const media = design([photo, image])
    expect(valid(setPhoto('p', { radius: 500 })(media)).elements[0]).toMatchObject({ radius: 30 })
    const swapped = valid(swapImage('i', 'b'.repeat(64), { width: 200, height: 200 })(media))
    expect(swapped.elements[1]).toMatchObject({ width: 100, height: 100, y: image.y - 25 })
  })

  it('centres new layers on a point, kept on the page', () => {
    const element = text('n', { width: 100, height: 40 })
    expect(centreOn(element, { x: 200, y: 150 }, doc.page)).toMatchObject({ x: 150, y: 130 })
    expect(centreOn(element, { x: 5, y: 5 }, doc.page)).toMatchObject({ x: 0, y: 0 })
  })
})

describe('verification QR capability', () => {
  const doc = design(
    [{ ...qr('v', { hidden: true }), kind: 'verify', runs: undefined } as never, text('t')].map(
      (e: Element) => {
        if (e.type !== 'qr') return e
        const { runs: _runs, ...rest } = e
        return rest as Element
      },
    ),
  )

  it('refuses edits that show a verification QR when signed out', async () => {
    let verifiable = false
    const { session } = await openSession(
      doc,
      verifyQrGuard(() => verifiable),
    )
    const result = session.apply(setFlag(['v'], 'hidden', false), { label: 'show' })
    expect(result).toEqual({ ok: false, code: 'refused', message: VERIFY_QR_SIGN_IN })
    expect(session.document.value!.elements[0]!.hidden).toBe(true)
    expect(session.apply(setFlag(['t'], 'hidden', true), { label: 'hide' }).ok).toBe(true)
    verifiable = true
    expect(session.apply(setFlag(['v'], 'hidden', false), { label: 'show' }).ok).toBe(true)
  })

  it('refuses a new visible verification QR, but leaves existing ones alone', () => {
    const guard = verifyQrGuard(() => false)
    const visible = valid({ ...doc, elements: doc.elements.map((e) => ({ ...e, hidden: false })) })
    expect(guard(doc, visible)).toBe(VERIFY_QR_SIGN_IN)
    expect(guard(visible, setFlag(['t'], 'hidden', true)(visible))).toBeNull()
  })
})
