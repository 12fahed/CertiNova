/// <reference types="node" />
import { describe, expect, it, vi } from 'vitest'
import { createNodeFontSource } from '@certinova/fonts/node'
import type {
  DesignDocument,
  LayoutEngine,
  LayoutReport,
  LayoutResult,
  PhotoElement,
  Result,
  RowValues,
  TextElement,
} from '@certinova/render'
import { design, NAME, text } from '@/test/docs.ts'
import { createScanClient, type ScanPort } from './client.ts'
import { createScanCollector, MAX_HITS, scanDesign, SHRINK_RATIO } from './collect.ts'
import { createScanEngines } from './engine.ts'
import { createScanHandler } from './handler.ts'
import { buildScanInput, uploadedFontHashes } from './input.ts'
import { issueText, issueTotal, scanNotices, unmatchedNotices } from './notices.ts'
import type { ScanCommand, ScanEvent, ScanRequest, ScanResult } from './protocol.ts'
import { scanStatusText } from './status.ts'

const SYSTEM = {
  shortId: 'K7QX-2M9D',
  issueDate: new Date(Date.UTC(2027, 2, 28)),
  expiryDate: null,
}
const COURSE = { key: 'course', label: 'Course', sample: 'Web Development' }
const PHOTO = { key: 'photo', label: 'Photo file' }

function photo(id: string): PhotoElement {
  return {
    id,
    name: id,
    x: 300,
    y: 10,
    width: 60,
    height: 60,
    rotation: 0,
    opacity: 1,
    locked: false,
    hidden: false,
    type: 'photo',
    field: 'photo',
    fit: 'cover',
    radius: 0,
  }
}

const nameText = (box: Partial<TextElement> = {}) =>
  text('name', {
    runs: [{ field: 'name' }],
    style: { ...text('x').style, size: 40 },
    fit: 'shrink',
    minSize: 20,
    ...box,
  })

const doc = design(
  [
    text('heading', { runs: [{ text: 'Certificate' }] }),
    nameText(),
    text('course', { runs: [{ text: 'for ' }, { field: 'course' }], fit: 'wrap' }),
    photo('photo'),
    text('hidden', { runs: [{ field: 'name' }], hidden: true }),
  ],
  [NAME, COURSE, PHOTO],
)

interface Fake {
  sizes?: Record<string, number>
  overflow?: Record<string, number>
  fallbacks?: { elementId: string; characters: string; font: string | null }[]
  photoMissing?: string
}

function result(fake: Fake): LayoutResult {
  const report: LayoutReport = {
    overflows: Object.entries(fake.overflow ?? {}).map(([elementId, size]) => ({
      elementId,
      size,
    })),
    fallbacks: fake.fallbacks ?? [],
    substitutions: [],
    missingPhotos:
      fake.photoMissing === undefined
        ? []
        : [{ elementId: 'photo', field: 'photo', value: fake.photoMissing }],
    missingAssets: [],
    record: { name: null, fields: {} },
  }
  const ops = Object.entries({ ...fake.sizes, ...fake.overflow }).map(([id, size]) => ({
    kind: 'text' as const,
    id,
    transform: [1, 0, 0, 1, 0, 0] as const,
    opacity: 1,
    runs: [{ size }],
  }))
  return {
    scene: { version: 1, width: 400, height: 300, ops, fonts: {} },
    report,
  } as unknown as LayoutResult
}

const row = (name: string, course = 'Maths'): RowValues => ({ name, course, photo: '' })

describe('scan design', () => {
  it('keeps visible text with fields and photos, on a white page', () => {
    const scanned = scanDesign({
      ...doc,
      page: { ...doc.page, background: { kind: 'pdf', asset: 'a'.repeat(64), page: 0 } },
    })
    expect(scanned.elements.map((e) => e.id)).toEqual(['name', 'course', 'photo'])
    expect(scanned.page.background).toEqual({ kind: 'color', color: '#FFFFFF' })
  })

  it('lists uploaded fonts the scanned text uses', () => {
    const font = { family: `asset:${'b'.repeat(64)}`, weight: 400, italic: false }
    const withFonts = design([
      nameText({ style: { ...nameText().style, font } }),
      text('static', {
        style: { ...text('x').style, font: { ...font, family: `asset:${'c'.repeat(64)}` } },
      }),
    ])
    expect(uploadedFontHashes(withFonts)).toEqual(['b'.repeat(64)])
  })
})

describe('scan rules', () => {
  const threshold = 40 * SHRINK_RATIO

  it('counts rows below 75% of the set size as shrunk, not those at it', () => {
    const collector = createScanCollector(doc, SYSTEM)
    collector.add(0, 'Asha', row('Asha'), result({ sizes: { name: 40 } }))
    collector.add(1, 'Long', row('Long'), result({ sizes: { name: threshold } }))
    collector.add(2, 'Longer', row('Longer'), result({ sizes: { name: threshold - 0.25 } }))
    const { issues } = collector.result(3)
    expect(issues).toEqual([
      {
        elementId: 'name',
        kind: 'shrink',
        count: 1,
        threshold: 30,
        hits: [{ row: 2, name: 'Longer', value: 'Longer', size: 29.75 }],
      },
    ])
  })

  it('counts rows that overflow at the minimum as overflow only', () => {
    const collector = createScanCollector(doc, SYSTEM)
    collector.add(0, 'X', row('X'), result({ overflow: { name: 20, course: 12 } }))
    const { issues } = collector.result(1)
    expect(issues.map((i) => [i.elementId, i.kind, i.count])).toEqual([
      ['name', 'overflow', 1],
      ['course', 'overflow', 1],
    ])
    expect(issues[0]!.minSize).toBe(20)
    expect(issues[1]!.minSize).toBeUndefined()
    expect(issues[1]!.hits[0]!.value).toBe('for Maths')
  })

  it('never counts shrinking for text that does not shrink', () => {
    const collector = createScanCollector(doc, SYSTEM)
    collector.add(0, 'X', row('X'), result({ sizes: { course: 5 } }))
    expect(collector.result(1).issues).toEqual([])
  })

  it('groups fallbacks by font and keeps their letters', () => {
    const collector = createScanCollector(doc, SYSTEM)
    const deva = 'bundled:noto-sans-devanagari'
    collector.add(
      0,
      'प्रिया',
      row('प्रिया'),
      result({
        sizes: { name: 40 },
        fallbacks: [{ elementId: 'name', characters: 'प्रिया', font: deva }],
      }),
    )
    collector.add(
      1,
      'राम',
      row('राम'),
      result({
        sizes: { name: 40 },
        fallbacks: [
          { elementId: 'name', characters: 'राम', font: deva },
          { elementId: 'name', characters: '𓀀', font: null },
        ],
      }),
    )
    const { issues } = collector.result(2)
    expect(issues.map((i) => [i.kind, i.font, i.count])).toEqual([
      ['fallback', deva, 2],
      ['fallback', null, 1],
    ])
    expect(issues[0]!.characters).toBe('प्रियाम')
  })

  it('collects rows without a photo', () => {
    const collector = createScanCollector(doc, SYSTEM)
    collector.add(0, 'A', row('A'), result({ photoMissing: '' }))
    collector.add(1, 'B', row('B'), result({ photoMissing: 'b.jpg' }))
    const [issue] = collector.result(2).issues
    expect(issue).toMatchObject({ elementId: 'photo', kind: 'photo', count: 2 })
    expect(issue!.hits.map((h) => h.value)).toEqual(['', 'b.jpg'])
  })

  it('keeps the first rows of a large issue and counts them all', () => {
    const collector = createScanCollector(doc, SYSTEM)
    for (let i = 0; i < MAX_HITS + 20; i++) {
      collector.add(i, `R${i}`, row(`R${i}`), result({ overflow: { name: 20 } }))
    }
    const [issue] = collector.result(MAX_HITS + 20).issues
    expect(issue!.count).toBe(MAX_HITS + 20)
    expect(issue!.hits).toHaveLength(MAX_HITS)
  })
})

describe('scan notices', () => {
  const fontName = (family: string) =>
    family.includes('devanagari') ? 'Noto Sans Devanagari' : family
  const issue = (over: Partial<ScanResult['issues'][number]>) => ({
    elementId: 'name',
    kind: 'shrink' as const,
    count: 3,
    hits: [],
    ...over,
  })

  it('says what happened in plain words', () => {
    expect(issueText(issue({ threshold: 30 }), doc, fontName)).toBe('3 names shrink below 30 pt')
    expect(issueText(issue({ count: 1, threshold: 43.5 }), doc, fontName)).toBe(
      '1 name shrinks below 43.5 pt',
    )
    expect(issueText(issue({ kind: 'overflow', count: 2, minSize: 20 }), doc, fontName)).toBe(
      "2 names don't fit even at 20 pt",
    )
    expect(issueText(issue({ kind: 'overflow', elementId: 'course' }), doc, fontName)).toBe(
      "3 rows don't fit in the box",
    )
    expect(
      issueText(
        issue({
          kind: 'fallback',
          count: 5,
          font: 'bundled:noto-sans-devanagari',
          characters: 'प',
        }),
        doc,
        fontName,
      ),
    ).toBe('5 names need a Hindi font — they use Noto Sans Devanagari')
    expect(issueText(issue({ kind: 'fallback', font: null, characters: '𓀀' }), doc, fontName)).toBe(
      '3 names have letters no font has — shown as boxes',
    )
    expect(issueText(issue({ kind: 'photo', elementId: 'photo', count: 1 }), doc, fontName)).toBe(
      '1 row has no matching photo',
    )
  })

  it('adds Show rows to each notice and totals the badge', () => {
    const shown: string[] = []
    const scan: ScanResult = {
      rows: 10,
      issues: [issue({ threshold: 30 }), issue({ kind: 'overflow', count: 2, minSize: 20 })],
    }
    const notices = scanNotices(scan, doc, { fontName, showRows: (i) => shown.push(i.kind) })
    const list = notices.get('name')!
    expect(list.map((n) => [n.tone, n.text])).toEqual([
      ['warn', '3 names shrink below 30 pt'],
      ['warn', "2 names don't fit even at 20 pt"],
    ])
    list[1]!.action!.run()
    expect(shown).toEqual(['overflow'])
    expect(issueTotal(scan)).toBe(5)
    expect(issueTotal(null)).toBe(0)
  })

  it('flags elements that show an unmatched field', () => {
    const notices = unmatchedNotices(doc, [COURSE])
    expect([...notices.keys()]).toEqual(['course'])
    expect(notices.get('course')![0]!.text).toBe('Course: no matching column — showing sample')
  })

  it('reports scan progress and results', () => {
    expect(scanStatusText({ status: 'running', done: 250, total: 2000, result: null })).toBe(
      'Checking every row… 250 of 2,000',
    )
    expect(
      scanStatusText({ status: 'done', ms: 1432, result: { rows: 2000, issues: [issue({})] } }),
    ).toBe('Checked 2,000 rows in 1.4 s · 3 issues')
  })
})

function request(id: number, rows: RowValues[], design: DesignDocument = doc): ScanRequest {
  return {
    type: 'scan',
    id,
    design,
    rows,
    names: rows.map((r) => r['name'] ?? ''),
    fonts: {},
    system: SYSTEM,
  }
}

describe('scan handler', () => {
  function fakeEngine(sizeFor: (name: string) => number): LayoutEngine {
    return {
      layout: async ({ row: values }): Promise<Result<LayoutResult>> => ({
        ok: true,
        value: result({ sizes: { name: sizeFor(values['name'] ?? '') } }),
      }),
    }
  }

  it('posts progress per slice and the result at the end', async () => {
    const events: ScanEvent[] = []
    let clock = 0
    const handler = createScanHandler({
      engine: async () => fakeEngine((name) => (name.length > 5 ? 22 : 40)),
      post: (event) => events.push(event),
      now: () => (clock += 5),
      sliceMs: 20,
      yieldNow: async () => {},
    })
    const rows = Array.from({ length: 10 }, (_, i) => row(i % 2 ? 'Venkataraghavan' : 'Asha'))
    await handler.handle(request(1, rows))
    const progress = events.filter((e) => e.type === 'progress')
    expect(progress.length).toBeGreaterThan(1)
    const done = events.at(-1)!
    expect(done.type).toBe('done')
    if (done.type !== 'done') return
    expect(done.result.rows).toBe(10)
    expect(done.result.issues[0]).toMatchObject({ kind: 'shrink', count: 5 })
  })

  it('drops a scan when a newer one starts or it is cancelled', async () => {
    const events: ScanEvent[] = []
    const gates: (() => void)[] = []
    const handler = createScanHandler({
      engine: async () => fakeEngine(() => 40),
      post: (event) => events.push(event),
      sliceMs: 0,
      yieldNow: () => new Promise((resolve) => gates.push(resolve)),
    })
    const rows = [row('A'), row('B'), row('C')]
    const drain = async (running: Promise<void>) => {
      let settled = false
      void running.then(() => (settled = true))
      while (!settled) {
        await new Promise((resolve) => setTimeout(resolve, 0))
        for (const gate of gates.splice(0)) gate()
      }
    }

    const first = handler.handle(request(1, rows))
    await vi.waitFor(() => expect(gates).toHaveLength(1))
    const second = handler.handle(request(2, rows))
    await vi.waitFor(() => expect(gates).toHaveLength(2))
    gates.shift()!()
    await first
    await drain(second)
    expect(events.filter((e) => e.type === 'done').map((e) => e.id)).toEqual([2])
    expect(events.filter((e) => e.id === 1 && e.type !== 'progress')).toEqual([])

    events.length = 0
    const third = handler.handle(request(3, rows))
    await vi.waitFor(() => expect(gates).toHaveLength(1))
    await handler.handle({ type: 'cancel', id: 3 })
    await drain(third)
    expect(events.filter((e) => e.type !== 'progress')).toEqual([])
  })

  it('reports a failed engine as an error event', async () => {
    const events: ScanEvent[] = []
    const handler = createScanHandler({
      engine: () => Promise.reject(new Error('wasm failed')),
      post: (event) => events.push(event),
    })
    await handler.handle(request(4, [row('A')]))
    expect(events).toEqual([{ type: 'error', id: 4, message: 'wasm failed' }])
  })
})

describe('scan client', () => {
  function fakePort() {
    const posted: ScanCommand[] = []
    const port: ScanPort & { posted: ScanCommand[]; disposed: boolean } = {
      posted,
      disposed: false,
      post: (command) => posted.push(command),
      onEvent: null,
      onFailure: null,
      dispose: () => void (port.disposed = true),
    }
    return port
  }
  const input = () => {
    const { type: _type, id: _id, ...rest } = request(0, [row('A')])
    return rest
  }
  const empty: ScanResult = { rows: 1, issues: [] }

  it('cancels the running scan when a new one starts and ignores its events', async () => {
    const port = fakePort()
    const client = createScanClient(() => port)
    const progress: number[] = []
    const first = client.scan(input())
    const second = client.scan(input(), (done) => progress.push(done))
    expect(await first).toEqual({ status: 'cancelled' })
    expect(port.posted.map((c) => [c.type, c.id])).toEqual([
      ['scan', 1],
      ['cancel', 1],
      ['scan', 2],
    ])
    port.onEvent!({ type: 'done', id: 1, result: empty, ms: 1 })
    port.onEvent!({ type: 'progress', id: 2, done: 1, total: 1 })
    port.onEvent!({ type: 'done', id: 2, result: empty, ms: 3 })
    expect(await second).toEqual({ status: 'done', result: empty, ms: 3 })
    expect(progress).toEqual([1])
  })

  it('moves to the fallback once when the worker fails, and posts the scan again', async () => {
    const worker = fakePort()
    const page = fakePort()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const client = createScanClient(
      () => worker,
      () => page,
    )
    const pending = client.scan(input())
    worker.onFailure!('no module workers')
    expect(worker.disposed).toBe(true)
    expect(page.posted.map((c) => c.type)).toEqual(['scan'])
    page.onEvent!({ type: 'done', id: 1, result: empty, ms: 9 })
    expect(await pending).toMatchObject({ status: 'done', ms: 9 })
    warn.mockRestore()
  })
})

describe('scan with the real engine', () => {
  const engines = createScanEngines({ fonts: createNodeFontSource() })
  const script = design(
    [
      nameText({
        style: {
          ...text('x').style,
          font: { family: 'bundled:pinyon-script', weight: 400, italic: false },
          size: 40,
        },
        width: 300,
        height: 60,
        minSize: 18,
      }),
    ],
    [NAME],
  )
  const names = [
    'Asha Rao',
    'Venkataraghavan Srinivasan Iyer',
    'प्रिया शर्मा',
    'Ananya Krishnamurthy Venkataraghavan Subramaniam Ramachandran Iyengar',
  ]

  it('finds shrunk, overflowing and Hindi names through the message protocol', async () => {
    const events: ScanEvent[] = []
    const handler = createScanHandler({ engine: engines, post: (e) => events.push(e) })
    const scan = await buildScanInput({
      design: script,
      mapping: { columns: new Map([['name', 'Name']]), unmatched: [] },
      rows: names.map((Name) => ({ Name })),
      labels: names,
      system: SYSTEM,
      readFont: async () => undefined,
    })
    // Messages cross a structured clone, as with a worker.
    await handler.handle(structuredClone({ ...scan, type: 'scan', id: 7 }) as ScanRequest)
    const done = events.find((e) => e.type === 'done')
    expect(done?.type).toBe('done')
    if (done?.type !== 'done') return
    const byKind = Object.fromEntries(done.result.issues.map((i) => [i.kind, i]))
    expect(byKind['overflow']?.hits.map((h) => h.row)).toEqual([3])
    expect(byKind['shrink']?.hits.map((h) => h.row)).toEqual([1])
    expect(byKind['shrink']?.hits[0]!.size).toBeLessThan(30)
    expect(byKind['fallback']).toMatchObject({ font: 'bundled:noto-sans-devanagari', count: 1 })
    expect(byKind['fallback']?.hits[0]).toMatchObject({ row: 2, name: 'प्रिया शर्मा' })
  })

  it('counts only rows whose photo is not in the list', async () => {
    const events: ScanEvent[] = []
    const handler = createScanHandler({ engine: engines, post: (e) => events.push(e) })
    const photoDesign = design([photo('pic')], [NAME, PHOTO])
    const files = ['asha.jpg', 'nobody.png', 'asha.jpg', '']
    const scan = await buildScanInput({
      design: photoDesign,
      mapping: {
        columns: new Map([
          ['name', 'Name'],
          ['photo', 'Photo'],
        ]),
        unmatched: [],
      },
      rows: files.map((Photo, i) => ({ Name: `P${i}`, Photo })),
      labels: files.map((_, i) => `P${i}`),
      system: SYSTEM,
      photo: (value) => (value === 'asha.jpg' ? { width: 300, height: 400 } : undefined),
      readFont: async () => undefined,
    })
    expect([...(scan.photos ?? new Map()).keys()]).toEqual(['asha.jpg'])
    await handler.handle(structuredClone({ ...scan, type: 'scan', id: 8 }) as ScanRequest)
    const done = events.find((e) => e.type === 'done')
    if (done?.type !== 'done') throw new Error('no result')
    const missing = done.result.issues.find((issue) => issue.kind === 'photo')
    expect(missing?.hits.map((hit) => hit.row)).toEqual([1, 3])
  })
})
