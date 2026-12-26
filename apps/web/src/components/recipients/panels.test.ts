// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { zipSync } from 'fflate'
import type { RecipientPhoto } from '@certinova/storage'
import { checkRows, labelsFrom } from '@/lib/recipients/checks.ts'
import type { PhotoCodec, PreparedPhoto } from '@/lib/recipients/photos.ts'
import { NAME } from '@/test/docs.ts'
import ChecksPanel from './ChecksPanel.vue'
import MatchColumns from './MatchColumns.vue'
import PhotoImportDialog from './PhotoImportDialog.vue'

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

const FIELDS = [NAME, { key: 'course', label: 'Course' }, { key: 'photo', label: 'Photo file' }]
const labelOf = labelsFrom(FIELDS)
const router = () =>
  createRouter({ history: createMemoryHistory(), routes: [{ path: '/:p(.*)*', component: {} }] })

describe('MatchColumns', () => {
  function render(fieldMap: Record<string, string | null>, likely: string[] = []) {
    wrapper = mount(MatchColumns, {
      props: {
        columns: Object.keys(fieldMap),
        fields: FIELDS,
        fieldMap,
        likely: new Set(likely),
        required: ['name', 'course'],
        labelOf,
        designLink: '/projects/p/design',
        editable: true,
      },
      global: { plugins: [router()] },
    })
    return wrapper
  }

  it('shows each column with its field, and the likely ones to check', () => {
    render({ 'Full Name': 'name', Track: 'course', Email: null }, ['Track'])
    const selects = wrapper!.findAll('select')
    expect(selects.map((s) => (s.element as HTMLSelectElement).value)).toEqual([
      'name',
      'course',
      '',
    ])
    expect(selects[0]!.text()).toContain('Course {course}')
    expect(wrapper!.text()).toContain('Likely match · check it')
    expect(wrapper!.findAll('label')[1]!.text()).toContain('Field for Track')
  })

  it('emits a new field for a column', async () => {
    render({ 'Full Name': 'name', Track: 'course', Email: null })
    await wrapper!.findAll('select')[2]!.setValue('course')
    expect(wrapper!.emitted('set-field')).toEqual([['Email', 'course']])
    await wrapper!.findAll('select')[0]!.setValue('')
    expect(wrapper!.emitted('set-field')![1]).toEqual(['Full Name', null])
  })

  it('lists required fields without a column and offers to add one', async () => {
    render({ 'Full Name': 'name', Email: null })
    expect(wrapper!.text()).toContain('Course has no column. Add one or map a column.')
    await wrapper!.get('button[aria-label="Add a column for Course"]').trigger('click')
    expect(wrapper!.emitted('add-column')).toEqual([['course']])
  })
})

describe('ChecksPanel', () => {
  const designs = [
    { id: 'd1', name: 'Main', document: {} as never },
    { id: 'd2', name: 'Badge', document: {} as never },
  ]

  it('shows blocking notices, warnings and photo stats', () => {
    const rows = [
      { N: 'Asha', C: '' },
      { N: 'Ravi', C: '' },
      { N: 'asha', C: '' },
    ]
    const result = checkRows(rows, { N: 'name', C: 'course' }, ['name', 'course'], {
      nameField: 'name',
    })
    wrapper = mount(ChecksPanel, {
      props: {
        summary: result.summary,
        labelOf,
        designs,
        photos: { stored: 4, matched: 2 },
        target: 'all',
      },
    })
    const items = wrapper.findAll('li').map((li) => li.text())
    expect(items).toEqual([
      '3 rows have no course. They block issuing.',
      '1 possible duplicate. You can still issue.',
    ])
    expect(wrapper.find('.bg-bad-soft').text()).toBe('3')
    expect(wrapper.find('.bg-warn-soft').text()).toBe('1')
    expect(wrapper.text()).toContain('4 photos added · 2 rows with a photo')
    expect(wrapper.text()).toContain('Each issued batch keeps its own copy of this list.')
  })

  it('chooses the design to check against', async () => {
    const result = checkRows([{ N: 'Asha' }], { N: 'name' }, ['name'])
    wrapper = mount(ChecksPanel, {
      props: { summary: result.summary, labelOf, designs, target: 'all' },
    })
    expect(wrapper.text()).toContain('Every row is ready to issue.')
    await wrapper.get('select').setValue('d2')
    expect(wrapper.emitted('update:target')).toEqual([['d2']])
  })
})

describe('PhotoImportDialog', () => {
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  const image = () => new Uint8Array([...PNG, 0, 0, 0, 0])
  const codec = {
    decode: vi.fn(async () => ({ width: 120, height: 160, close: vi.fn() })),
    encodePng: vi.fn(async () => image()),
    encode: vi.fn(async () => image()),
  } as unknown as PhotoCodec

  function stored(fileName: string): RecipientPhoto {
    return {
      id: fileName,
      listId: 'l1',
      fileKey: fileName.toLowerCase(),
      fileName,
      mime: 'image/png',
      size: 12,
      width: 120,
      height: 160,
      sha256: fileName,
      createdAt: 1,
    }
  }

  it('reads a ZIP, saves the photos and reports the matches', async () => {
    const saved: PreparedPhoto[] = []
    const store = vi.fn(async (photos: readonly PreparedPhoto[]) => {
      saved.push(...photos)
      await wrapper!.setProps({ photos: photos.map((p) => stored(p.fileName)) })
    })
    wrapper = mount(PhotoImportDialog, {
      attachTo: document.body,
      props: {
        open: true,
        values: ['asha.png', 'ravi', 'meera.jpg', 'priya'],
        photos: [],
        store,
        codec,
      },
    })
    await flushPromises()
    const zip = zipSync({
      'photos/Asha.png': image(),
      'photos/ravi.png': image(),
      'photos/extra.png': image(),
      'photos/priya.png': image(),
      'photos/priya.jpg': image(),
      'photos/notes.txt': new TextEncoder().encode('hello'),
    })
    const input = document.querySelector<HTMLInputElement>('input[accept^=".zip"]')!
    Object.defineProperty(input, 'files', { value: [new File([zip], 'photos.zip')] })
    input.dispatchEvent(new Event('change'))
    await vi.waitFor(() =>
      expect(document.querySelector('[data-testid=photo-summary]')).not.toBeNull(),
    )
    expect(saved.map((p) => p.fileName)).toEqual([
      'Asha.png',
      'extra.png',
      'priya.jpg',
      'priya.png',
      'ravi.png',
    ])
    const summary = document.querySelector('[data-testid=photo-summary]')!.textContent!
    expect(summary).toContain('5 photos added.')
    expect(summary).toMatch(/2\s*rows have their photo/)
    expect(summary).toMatch(/2\s*rows have no matching photo/)
    expect(summary).toMatch(/3\s*photos match no row/)
    expect(summary).toContain('extra.png')
    expect(summary).toContain('“priya” matches priya.jpg and priya.png')
    expect(summary).toContain('photos/notes.txt (not a PNG, JPEG or WebP image)')
  })
})
