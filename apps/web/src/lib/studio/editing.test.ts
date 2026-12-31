// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import type { DesignDocument, LayoutReport, Run, RunStyle } from '@certinova/render'
import { getBundledFamily } from '@certinova/fonts'
import { STUDIO_LENGTH_UNIT, STUDIO_RECENT_COLOURS } from '@/database/settings-keys.ts'
import type { DocumentMutator } from '@/lib/design/commands.ts'
import {
  insertText,
  rangeStyle,
  replaceRange,
  runsToTemplate,
  sliceRuns,
  splitRuns,
  styleRange,
  suggestLang,
  templateToRuns,
} from '@/lib/design/runs.ts'
import type { LengthUnit } from '@/lib/design/units.ts'
import { design, NAME, text } from '@/test/docs.ts'
import { createStudioActions } from './actions.ts'
import {
  bundledOption,
  familyWeights,
  groupFontOptions,
  nearestWeight,
  scriptBadges,
  uploadedOption,
} from './fonts/catalog.ts'
import { MAX_FONT_BYTES, maxFontBytes, prepareFontBytes, readFontName } from './fonts/font-file.ts'
import type { EditOptions } from './history.ts'
import { dropIndex, layerRows, rangeBetween } from './layer-rows.ts'
import { readRuns, renderRuns, setSelectionOffsets, selectionOffsets } from './run-dom.ts'
import { createSelection } from './selection.ts'
import { selectionKey, studioCommand } from './shortcuts.ts'
import { bindStudioSettings, pushRecentColour, type SettingsPort } from './studio-settings.ts'
import { elementNotices, issueCounts } from './warnings.ts'

const bold: RunStyle = { font: { weight: 700 } }

describe('runs', () => {
  const runs: Run[] = [{ text: 'Dear ' }, { field: 'name' }, { text: ', well done' }]

  it('counts chips as one character when splitting and slicing', () => {
    expect(splitRuns(runs, 6)).toEqual([
      [{ text: 'Dear ' }, { field: 'name' }],
      [{ text: ', well done' }],
    ])
    expect(sliceRuns(runs, 3, 8)).toEqual([{ text: 'r ' }, { field: 'name' }, { text: ', ' }])
  })

  it('inserts and replaces text, taking the style before', () => {
    const styled: Run[] = [{ text: 'Hi', style: bold }, { text: ' there' }]
    expect(insertText(styled, 2, '!')).toEqual([{ text: 'Hi!', style: bold }, { text: ' there' }])
    expect(replaceRange(runs, 5, 6, [{ text: 'friend' }])).toEqual([
      { text: 'Dear friend, well done' },
    ])
  })

  it('styles a range and reports the shared style', () => {
    const next = styleRange([{ text: 'Hello world' }], 6, 11, { weight: 700 })
    expect(next).toEqual([{ text: 'Hello ' }, { text: 'world', style: bold }])
    expect(rangeStyle(next, 6, 11)).toMatchObject({ weight: 700 })
    expect(styleRange(next, 0, 11, { weight: null })).toEqual([{ text: 'Hello world' }])
  })

  it('round-trips the template form with escapes, fields and dates', () => {
    const template = 'Hi {name}, {{x}} on {@issue-date|dd/MM/yyyy} #{@short-id} {nope}'
    const parsed = templateToRuns(template, ['name'])
    expect(parsed).toEqual([
      { text: 'Hi ' },
      { field: 'name' },
      { text: ', {x} on ' },
      { system: 'issue-date', format: 'dd/MM/yyyy' },
      { text: ' #' },
      { system: 'short-id' },
      { text: ' {nope}' },
    ])
    expect(templateToRuns(runsToTemplate(parsed), ['name'])).toEqual(parsed)
    expect(templateToRuns('{@short-id|dd/MM/yyyy}', [])).toEqual([
      { text: '{@short-id|dd/MM/yyyy}' },
    ])
  })

  it('suggests a language from the letters', () => {
    expect(suggestLang('नमस्ते', 'en')).toBe('hi')
    expect(suggestLang('नमस्ते', 'mr')).toBeNull()
    expect(suggestLang('Hello', 'hi')).toBe('en')
    expect(suggestLang('  ', 'hi')).toBeNull()
  })
})

describe('run editor DOM', () => {
  const chip = () => ({ label: 'Name' })
  const runs: Run[] = [{ text: 'Dear ', style: bold }, { field: 'name' }, { text: '!\nBye' }]

  it('reads back what it renders', () => {
    const root = document.createElement('div')
    renderRuns(root, runs, { chip })
    expect(root.querySelector('[data-chip]')?.getAttribute('contenteditable')).toBe('false')
    expect(readRuns(root)).toEqual(runs)
  })

  it('reads text the browser typed next to chips and line breaks as newlines', () => {
    const root = document.createElement('div')
    renderRuns(root, runs, { chip })
    root.append(document.createTextNode(' x'))
    root.append(document.createElement('br'))
    root.append(document.createElement('br'))
    expect(runsToTemplate(readRuns(root))).toBe('Dear {name}!\nBye x\n')
  })

  it('maps selections to model offsets with chips as one character', () => {
    const root = document.createElement('div')
    document.body.append(root)
    renderRuns(root, runs, { chip })
    setSelectionOffsets(root, 5, 7)
    expect(selectionOffsets(root)).toMatchObject({ start: 5, end: 7 })
    root.remove()
  })
})

describe('layer rows', () => {
  const doc = design([
    text('a'),
    text('g1', { group: 'g' }),
    text('b'),
    text('g2', { group: 'g' }),
    text('lone', { group: 'h' }),
  ])

  it('lists top-first, a group under a header at its top member', () => {
    const rows = layerRows(doc)
    expect(
      rows.map((r) =>
        r.kind === 'group' ? `[${r.group}]` : `${'  '.repeat(r.depth)}${r.element.id}`,
      ),
    ).toEqual(['lone', '[g]', '  g2', '  g1', 'b', 'a'])
    expect(rangeBetween(rows, 'g2', 'b')).toEqual(['g2', 'g1', 'b'])
  })

  it('finds the paint index for a drop above or below a row', () => {
    expect(dropIndex(doc, ['a'], ['b'], 'above')).toBe(2)
    expect(dropIndex(doc, ['lone'], ['a'], 'below')).toBe(0)
    expect(dropIndex(doc, ['b'], ['g1', 'g2'], 'above')).toBe(3)
  })
})

function actionsFor(initial: DesignDocument) {
  let doc = initial
  const edits: EditOptions[] = []
  const told: string[] = []
  const selection = createSelection()
  const clipboard = { content: null, pastes: 0 }
  const actions = createStudioActions(
    {
      designId: 'd1',
      document: () => doc,
      selection,
      edit(mutator: DocumentMutator, options: EditOptions) {
        doc = mutator(doc)
        edits.push(options)
        return true
      },
      tell: (message) => told.push(message),
    },
    clipboard,
  )
  return { actions, selection, edits, told, doc: () => doc }
}

describe('studio actions', () => {
  it('merges held arrow keys into one step per selection', () => {
    const t = actionsFor(design([text('a'), text('b')]))
    t.selection.set(['a'])
    t.actions.nudge(1, 0)
    t.actions.nudge(10, 0)
    expect(t.doc().elements[0]).toMatchObject({ x: 11 })
    expect(new Set(t.edits.map((e) => e.coalesceKey)).size).toBe(1)
    t.selection.set(['a', 'b'])
    t.actions.nudge(0, 1)
    expect(new Set(t.edits.map((e) => e.coalesceKey)).size).toBe(2)
  })

  it('leaves locked layers in place', () => {
    const t = actionsFor(design([text('a', { locked: true }), text('b')]))
    t.selection.set(['a', 'b'])
    t.actions.nudge(5, 0)
    expect(t.doc().elements.map((e) => e.x)).toEqual([0, 5])
  })

  it('duplicates, copies and pastes with offsets, selecting the copies', () => {
    const t = actionsFor(design([text('a', { name: 'Title' })]))
    t.selection.set(['a'])
    expect(t.actions.duplicate()).toBe(true)
    const copyId = t.selection.ids.value[0]!
    expect(copyId).not.toBe('a')
    expect(t.doc().elements.at(-1)).toMatchObject({ id: copyId, x: 10, y: 10, name: 'Title 2' })
    t.selection.set(['a'])
    t.actions.copy()
    t.actions.paste()
    t.actions.paste()
    expect(
      t
        .doc()
        .elements.slice(-2)
        .map((e) => e.x),
    ).toEqual([10, 20])
  })

  it('pastes a cut in place and says when fields are missing', () => {
    const t = actionsFor(design([text('a', { x: 30, runs: [{ field: 'name' }] })], [NAME]))
    t.selection.set(['a'])
    t.actions.cut()
    expect(t.doc().elements).toHaveLength(0)
    t.actions.paste()
    expect(t.doc().elements[0]).toMatchObject({ x: 30 })

    const other = actionsFor(design([], []))
    other.actions.paste()
    expect(other.told).toEqual([])
    const shared = { content: null, pastes: 0 } as never
    const from = createStudioActions(
      {
        designId: 'd1',
        document: () => t.doc(),
        selection: t.selection,
        edit: () => true,
        tell: () => {},
      },
      shared,
    )
    t.selection.set([t.doc().elements[0]!.id])
    from.copy()
    let doc = design([], [])
    const told: string[] = []
    const to = createStudioActions(
      {
        designId: 'd2',
        document: () => doc,
        selection: createSelection(),
        edit: (m) => ((doc = m(doc)), true),
        tell: (m) => told.push(m),
      },
      shared,
    )
    expect(to.paste()).toBe(false)
    expect(told[0]).toMatch(/1 layer left out/)
  })

  it('groups, ungroups and deletes the selection', () => {
    const t = actionsFor(design([text('a'), text('b')]))
    t.selection.set(['a', 'b'])
    t.actions.group()
    const group = t.doc().elements[0]!.group
    expect(group).toBeDefined()
    expect(t.doc().elements[1]!.group).toBe(group)
    t.actions.ungroup()
    expect(t.doc().elements.some((e) => e.group)).toBe(false)
    t.actions.remove()
    expect(t.doc().elements).toHaveLength(0)
    expect(t.selection.ids.value).toEqual([])
  })

  it('selects all visible, unlocked layers', () => {
    const t = actionsFor(
      design([text('a'), text('b', { hidden: true }), text('c', { locked: true })]),
    )
    t.actions.selectAll()
    expect(t.selection.ids.value).toEqual(['a'])
  })
})

describe('shortcuts', () => {
  const key = (k: string, extra: Partial<KeyboardEventInit> = {}) =>
    ({
      key: k,
      code: '',
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      altKey: false,
      ...extra,
    }) as never

  it('maps studio commands', () => {
    expect(studioCommand(key('a', { ctrlKey: true }))).toBe('select-all')
    expect(studioCommand(key('d', { metaKey: true }))).toBe('duplicate')
    expect(studioCommand(key('g', { ctrlKey: true }))).toBe('group')
    expect(studioCommand(key('G', { ctrlKey: true, shiftKey: true }))).toBe('ungroup')
    expect(studioCommand(key(']', { ctrlKey: true }))).toEqual({ reorder: 'forward' })
    expect(studioCommand(key('{', { ctrlKey: true, shiftKey: true }))).toEqual({ reorder: 'back' })
  })

  it('nudges 1 pt, 10 with Shift', () => {
    expect(selectionKey(key('ArrowLeft'))).toEqual({ nudge: { dx: -1, dy: 0 } })
    expect(selectionKey(key('ArrowDown', { shiftKey: true }))).toEqual({ nudge: { dx: 0, dy: 10 } })
    expect(selectionKey(key('Delete'))).toBe('delete')
    expect(selectionKey(key('Escape'))).toBe('escape')
  })
})

describe('studio settings', () => {
  function fakeSettings(initial: Record<string, unknown>) {
    const saved = new Map(Object.entries(initial))
    const port: SettingsPort = {
      get: async (k) => saved.get(k),
      set: async (k, v) => saved.set(k, v),
    }
    return { port, saved }
  }

  it('loads the saved unit and colours and saves changes', async () => {
    const { port, saved } = fakeSettings({
      [STUDIO_LENGTH_UNIT]: 'mm',
      [STUDIO_RECENT_COLOURS]: ['#AA0000', 'red', 7],
    })
    const unit = ref<LengthUnit>('pt')
    const colours = ref<string[]>([])
    const stop = await bindStudioSettings(port, unit, colours)
    expect(unit.value).toBe('mm')
    expect(colours.value).toEqual(['#AA0000'])
    unit.value = 'in'
    colours.value = pushRecentColour(colours.value, '#00aa00')
    await nextTick()
    expect(saved.get(STUDIO_LENGTH_UNIT)).toBe('in')
    expect(saved.get(STUDIO_RECENT_COLOURS)).toEqual(['#00AA00', '#AA0000'])
    stop()
  })

  it('keeps the defaults for junk values', async () => {
    const unit = ref<LengthUnit>('pt')
    const colours = ref<string[]>([])
    const stop = await bindStudioSettings(
      fakeSettings({ [STUDIO_LENGTH_UNIT]: 'cubit' }).port,
      unit,
      colours,
    )
    expect(unit.value).toBe('pt')
    stop()
  })

  it('keeps eight recent colours, newest first, no repeats', () => {
    let list: string[] = []
    for (let i = 0; i < 10; i++) list = pushRecentColour(list, `#00000${i}`)
    list = pushRecentColour(list, '#000005')
    expect(list).toHaveLength(8)
    expect(list.slice(0, 2)).toEqual(['#000005', '#000009'])
  })
})

describe('fonts', () => {
  it('lists weights, groups and the Hindi badge', () => {
    const inter = getBundledFamily('inter')!
    expect(familyWeights(inter)).toContain(700)
    const hind = bundledOption(getBundledFamily('hind')!)
    expect(scriptBadges(hind)).toContain('Hindi')
    const mine = uploadedOption({ sha256: 'a'.repeat(64), name: 'My Font.ttf' })
    const groups = groupFontOptions([hind, mine])
    expect(groups.map((g) => g.label)).toContain('Your fonts')
    expect(nearestWeight(hind, 650)).toBe(600)
  })

  it('reads the full name of a TTF and accepts it', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const path = resolve(here, '../../../../../packages/fonts/files/allura/allura-regular.ttf')
    const bytes = new Uint8Array(readFileSync(path))
    expect(readFontName(bytes)).toBe('Allura Regular')
    expect(prepareFontBytes('allura.ttf', bytes)).toMatchObject({ ok: true, mime: 'font/ttf' })
  })

  it('refuses empty, oversized and non-font files', () => {
    expect(prepareFontBytes('a.ttf', new Uint8Array())).toMatchObject({ ok: false })
    expect(prepareFontBytes('a.ttf', new Uint8Array(MAX_FONT_BYTES + 1))).toMatchObject({
      ok: false,
      message: expect.stringMatching(/up to/),
    })
    const woff = new TextEncoder().encode('wOFF0000000000000000000000000000')
    expect(prepareFontBytes('a.woff', woff)).toMatchObject({ ok: false })
  })

  it('allows larger fonts on desktop, where CJK fonts come from the computer', () => {
    expect(maxFontBytes('web')).toBe(10_000_000)
    expect(maxFontBytes('desktop')).toBe(40_000_000)
    expect(MAX_FONT_BYTES).toBe(10_000_000)
    const big = new Uint8Array(15_000_000)
    expect(prepareFontBytes('cjk.otf', big).ok).toBe(false)
    expect(prepareFontBytes('cjk.otf', big)).toMatchObject({
      message: '“cjk.otf” is 15 MB. Fonts can be up to 10 MB.',
    })
    // Past the size check: these zeros are not a font.
    expect(prepareFontBytes('cjk.otf', big, maxFontBytes('desktop'))).toMatchObject({
      ok: false,
      message: expect.stringMatching(/can't be used/),
    })
    expect(prepareFontBytes('huge.otf', new Uint8Array(40_000_001), 40_000_000)).toMatchObject({
      message: '“huge.otf” is 40 MB. Fonts can be up to 40 MB.',
    })
  })
})

describe('warnings', () => {
  const report: LayoutReport = {
    overflows: [{ elementId: 't', size: 10 }],
    fallbacks: [{ elementId: 't', characters: 'नम', font: 'bundled:hind' }],
    substitutions: [],
    missingPhotos: [],
    missingAssets: [{ elementId: 'i', asset: 'x' }],
  } as never

  it('words overflow and Hindi fallback for the element', () => {
    const element = text('t', { fit: 'shrink', minSize: 10 })
    const notices = elementNotices(report, element, { fontName: () => 'Hind' })
    expect(notices.map((n) => n.text)).toEqual([
      "Doesn't fit at 10 pt minimum",
      'Hindi letters use Hind — this font has no Hindi',
    ])
  })

  it('counts issues per element, not info-only fallbacks', () => {
    expect([...issueCounts(report)]).toEqual([
      ['t', 1],
      ['i', 1],
    ])
  })
})
