// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { TooltipProvider } from 'reka-ui'
import type { DesignDocument } from '@certinova/render'
import type { RecipientList, RecipientPhoto } from '@certinova/storage'
import {
  createRowPreview,
  provideRowPreview,
  type RowPreview,
} from '@/composables/studio/useRowPreview.ts'
import { useRowShortcuts } from '@/composables/studio/useStudioLifecycle.ts'
import { createStudio, provideStudio, type StudioContext } from '@/composables/studio/useStudio.ts'
import { createPositionMemory, type PositionMemory } from '@/lib/rows/navigation.ts'
import type { RowSource } from '@/lib/rows/row-source.ts'
import type { RecipientCells } from '@/lib/rows/row-values.ts'
import type { ScanClient, ScanInput, ScanOutcome } from '@/lib/scan/client.ts'
import type { ScanResult } from '@/lib/scan/protocol.ts'
import type { RenderService } from '@/lib/render/render-service.ts'
import { design, NAME, openSession, photo, text } from '@/test/docs.ts'
import RowNavigator from './RowNavigator.vue'

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

const COURSE = { key: 'course', label: 'Course', sample: 'Sample course' }
const NAMES = ['Asha Rao', 'Ravi Kumar', 'Kumar Sanu', 'प्रिया शर्मा', 'Venkataraghavan S.']

function list(id: string, name: string, columns: string[], rowCount: number): RecipientList {
  return {
    id,
    projectId: 'p1',
    name,
    columns,
    rowCount,
    fieldMap: {},
    source: null,
    photoCount: 0,
    createdAt: 1,
    updatedAt: 1,
    purgedAt: null,
  }
}

const LISTS = [
  list('l1', 'Spring batch', ['Full Name', 'Email'], NAMES.length),
  list('l2', 'Second', ['Name', 'Course'], 1),
]
const ROWS: Record<string, RecipientCells[]> = {
  l1: NAMES.map((name, i) => ({ 'Full Name': name, Email: `p${i}@example.com` })),
  l2: [{ Name: 'Solo', Course: 'Pottery' }],
}

const source: RowSource = {
  lists: async () => LISTS,
  page: async (id, offset, limit) => ROWS[id]!.slice(offset, offset + limit),
  all: async (id) => ROWS[id]!,
}

const RESULT: ScanResult = {
  rows: NAMES.length,
  issues: [
    {
      elementId: 'name',
      kind: 'shrink',
      count: 2,
      threshold: 30,
      hits: [
        { row: 1, name: 'Ravi Kumar', value: 'Ravi Kumar', size: 28 },
        { row: 4, name: 'Venkataraghavan S.', value: 'Venkataraghavan S.', size: 24.5 },
      ],
    },
    {
      elementId: 'name',
      kind: 'fallback',
      count: 1,
      font: 'bundled:noto-sans-devanagari',
      characters: 'प्रियाशर्म',
      hits: [{ row: 3, name: 'प्रिया शर्मा', value: 'प्रिया शर्मा', size: 40 }],
    },
  ],
}

function fakeScanner() {
  const inputs: ScanInput[] = []
  const scanner: ScanClient & { inputs: ScanInput[]; cancels: number } = {
    inputs,
    cancels: 0,
    scan: async (input) => {
      inputs.push(input)
      return { status: 'done', result: RESULT, ms: 12 } satisfies ScanOutcome
    },
    cancel: () => void scanner.cancels++,
    dispose: () => {},
  }
  return scanner
}

const render = {
  assets: { list: async () => [], read: async () => undefined },
} as unknown as RenderService

async function setup(
  memory: PositionMemory = createPositionMemory(),
  overrides: { source?: RowSource; doc?: DesignDocument } = {},
) {
  const doc =
    overrides.doc ??
    design(
      [
        text('name', { runs: [{ field: 'name' }] }),
        text('course', { runs: [{ field: 'course' }] }),
      ],
      [NAME, COURSE],
    )
  const { store, session } = await openSession(doc)
  const scanner = fakeScanner()
  let studio!: StudioContext
  let preview!: RowPreview
  const Harness = defineComponent({
    setup() {
      studio = createStudio({
        projectId: 'p1',
        designId: 'd1',
        store,
        session,
        render,
        editable: ref(true),
      })
      provideStudio(studio)
      preview = createRowPreview(studio, {
        designId: 'd1',
        source: overrides.source ?? source,
        scanner,
        memory,
        debounceMs: 0,
      })
      provideRowPreview(preview)
      useRowShortcuts(preview)
      return () => h(TooltipProvider, () => h('div', [h(RowNavigator)]))
    },
  })
  wrapper = mount(Harness, { attachTo: document.body })
  await settle()
  return { studio, preview, scanner, session }
}

async function settle(): Promise<void> {
  await flushPromises()
  await new Promise((resolve) => setTimeout(resolve, 5))
  await flushPromises()
}

const button = (pattern: RegExp) =>
  [...document.body.querySelectorAll('button')].find((b) =>
    pattern.test(b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''),
  )
const caption = () =>
  document.body.querySelector('[data-testid=row-caption]')!.textContent!.replace(/\s+/g, ' ').trim()

async function openPicker(): Promise<void> {
  ;(document.body.querySelector('[data-testid=row-caption]') as HTMLButtonElement).click()
  await settle()
}

async function type(input: HTMLInputElement, value: string): Promise<void> {
  input.value = value
  input.dispatchEvent(new Event('input'))
  await nextTick()
}

describe('RowNavigator', () => {
  it("uses the list's own column matches and draws its photos", async () => {
    const matched = {
      ...list('l3', 'Matched', ['Who', 'Track', 'Pic'], 2),
      fieldMap: { Who: 'name', Track: 'course', Pic: 'photo' },
      photoCount: 1,
    }
    const cells = [
      { Who: 'Asha', Track: 'Pottery', Pic: 'asha' },
      { Who: 'Ravi', Track: 'Weaving', Pic: 'ravi.png' },
    ]
    const stored: RecipientPhoto = {
      id: 'ph1',
      listId: 'l3',
      fileKey: 'asha.jpg',
      fileName: 'Asha.jpg',
      mime: 'image/jpeg',
      size: 10,
      width: 30,
      height: 40,
      sha256: 'abc',
      createdAt: 1,
    }
    const custom: RowSource = {
      lists: async () => [matched],
      page: async (_id, offset, limit) => cells.slice(offset, offset + limit),
      all: async () => cells,
      photos: async () => [stored],
    }
    const doc = design(
      [text('name', { runs: [{ field: 'name' }] }), photo('pic', 'photo')],
      [NAME, COURSE, { key: 'photo', label: 'Photo file' }],
    )
    const { studio, preview, scanner } = await setup(createPositionMemory(), {
      source: custom,
      doc,
    })
    await preview.selectList('l3')
    await settle()
    expect(studio.previewRow.value).toEqual({ name: 'Asha', course: 'Pottery', photo: 'asha' })
    expect(studio.previewPhotos.value?.('asha')).toEqual({
      asset: 'photo:ph1:abc',
      width: 30,
      height: 40,
    })
    expect(studio.previewPhotos.value?.('ravi.png')).toBeUndefined()
    const scanned = scanner.inputs.at(-1)!
    expect([...(scanned.photos ?? new Map()).entries()]).toEqual([
      ['asha', { width: 30, height: 40 }],
    ])
  })

  it('starts on sample values with nothing to step through', async () => {
    const { studio } = await setup()
    expect(caption()).toContain('Sample values')
    expect(button(/^Previous row$/)!.disabled).toBe(true)
    expect(button(/^Next row$/)!.disabled).toBe(true)
    expect(studio.previewRow.value).toBeNull()
  })

  it('previews a list row by row, with the keyboard too', async () => {
    const { studio, preview } = await setup()
    await openPicker()
    button(/^Spring batch/)!.click()
    await settle()
    expect(caption()).toBe('Row 1 of 5 · Asha Rao. Choose rows')
    expect(studio.previewRow.value).toEqual({ name: 'Asha Rao', course: 'Sample course' })
    expect(document.body.textContent).toContain('Course: no matching column — showing sample')

    button(/^Next row$/)!.click()
    await nextTick()
    expect(caption()).toContain('Row 2 of 5 · Ravi Kumar')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true }))
    await nextTick()
    expect(preview.position.value).toMatchObject({ index: 2 })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true }))
    await nextTick()
    expect(preview.position.value).toMatchObject({ index: 0 })
    expect(button(/^Previous row$/)!.disabled).toBe(true)
  })

  it('jumps to a row number and finds a name', async () => {
    const { preview } = await setup()
    await openPicker()
    button(/^Spring batch/)!.click()
    await settle()

    const jump = document.body.querySelector<HTMLInputElement>('input[inputmode=numeric]')!
    await type(jump, '9')
    button(/^Go$/)!.click()
    await nextTick()
    expect(document.body.textContent).toContain('Enter a row from 1 to 5')
    await type(jump, '5')
    jump.form!.requestSubmit()
    await settle()
    expect(caption()).toContain('Row 5 of 5 · Venkataraghavan S.')

    await openPicker()
    const search = document.body.querySelector<HTMLInputElement>('input[type=search]')!
    await type(search, 'kumar')
    const results = [
      ...document.body.querySelectorAll('[data-testid=row-search-results] button'),
    ].map((b) => b.getAttribute('aria-label'))
    expect(results).toEqual(['Row 3, Kumar Sanu', 'Row 2, Ravi Kumar'])
    button(/^Row 3, Kumar Sanu$/)!.click()
    await settle()
    expect(preview.position.value).toMatchObject({ index: 2 })
  })

  it('shows scan issues as notices, a badge and a Show rows sheet', async () => {
    const { studio, preview, scanner } = await setup()
    await openPicker()
    button(/^Second/)!.click()
    await settle()
    expect(scanner.inputs).toHaveLength(1)
    expect(scanner.inputs[0]!.rows).toEqual([{ name: 'Solo', course: 'Pottery' }])
    expect(document.body.querySelector('[data-testid=scan-status]')!.textContent).toContain(
      'Checked 5 rows in 12 ms · 3 issues',
    )
    await preview.selectList('l1')
    await settle()

    const badge = document.body.querySelector<HTMLButtonElement>('[data-testid=row-issues-badge]')!
    expect(badge.textContent!.trim()).toBe('3')
    const notices = studio.extraNotices.value.get('name')!
    expect(notices.map((n) => n.text)).toEqual([
      '2 names shrink below 30 pt',
      '1 name needs a Hindi font — it uses Noto Sans Devanagari',
    ])
    notices[0]!.action!.run()
    await settle()
    const sheet = document.body.querySelector('[data-testid=row-issues]')!
    expect(sheet.textContent).toContain('2 names shrink below 30 pt')
    expect(sheet.textContent).toContain('Venkataraghavan S.')
    expect(sheet.textContent).not.toContain('प्रिया')

    button(/^Row 5, Venkataraghavan S\./)!.click()
    await settle()
    expect(preview.position.value).toMatchObject({ listId: 'l1', index: 4 })
    expect(studio.selection.ids.value).toEqual(['name'])
    expect(document.body.querySelector('[data-testid=row-issues]')).toBeNull()

    badge.click()
    await settle()
    expect(document.body.querySelector('[data-testid=row-issues]')!.textContent).toContain('प्रिया')
  })

  it('rescans after an edit and clears everything in sample mode', async () => {
    const { studio, preview, scanner, session } = await setup()
    await preview.refreshLists()
    await preview.selectList('l1')
    await settle()
    expect(scanner.inputs).toHaveLength(1)

    const doc = session.document.value!
    studio.edit(() => ({ ...doc, elements: doc.elements.slice(0, 1) }), { label: 'remove' })
    await settle()
    expect(scanner.inputs).toHaveLength(2)
    expect(scanner.inputs[1]!.design.elements).toHaveLength(1)

    preview.useSample()
    await settle()
    expect(studio.extraNotices.value.size).toBe(0)
    expect(studio.previewRow.value).toBeNull()
    expect(scanner.cancels).toBeGreaterThan(0)
    expect(document.body.querySelector('[data-testid=row-issues-badge]')).toBeNull()
  })

  it('remembers the row for the design during the session', async () => {
    const memory = createPositionMemory()
    const first = await setup(memory)
    await first.preview.refreshLists()
    await first.preview.selectList('l1', 3)
    await settle()
    wrapper!.unmount()
    wrapper = null
    document.body.innerHTML = ''

    const again = await setup(memory)
    await vi.waitFor(() => expect(caption()).toContain('Row 4 of 5 · प्रिया शर्मा'))
    expect(again.studio.previewRow.value).toMatchObject({ name: 'प्रिया शर्मा' })
  })
})
