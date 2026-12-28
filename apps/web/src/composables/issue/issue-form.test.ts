import { describe, expect, it, vi } from 'vitest'
import { computed, nextTick, ref, shallowRef } from 'vue'
import type { RecipientList } from '@certinova/storage'
import { sampleKeyProvider } from '@/lib/generate/index.ts'
import { testDesign } from '@/lib/generate/testing.ts'
import { issueRows } from '@/lib/issue/rows.ts'
import { labelsFrom } from '@/lib/recipients/checks.ts'
import { createIssueForm } from './issue-form.ts'
import type { IssueSources } from './issue-sources.ts'
import type { IssuerKey } from './useIssuerKey.ts'

const design = testDesign()
const list = {
  id: 'l',
  projectId: 'p',
  columns: ['Name', 'Course'],
  fieldMap: { Name: 'name', Course: 'course' },
} as unknown as RecipientList

function sources(values: { Name: string; Course: string }[]): IssueSources {
  const rows = values.map((v, i) => ({ id: `r${i}`, values: v }))
  return {
    status: ref('ready'),
    error: shallowRef(null),
    projectTitle: ref('Hackathon'),
    designs: shallowRef([{ id: 'd', name: 'Main', document: design, version: 1 }]),
    lists: shallowRef([list]),
    designId: ref('d'),
    listId: ref('l'),
    design: computed(() => ({ id: 'd', name: 'Main', document: design, version: 1 })),
    list: computed(() => list),
    loadingRows: ref(false),
    selection: shallowRef(null),
    rows: computed(() => issueRows({ design, list, rows, photos: [] })),
    photos: computed(() => () => undefined),
    labelOf: computed(() => labelsFrom(design.fields)),
    load: async () => undefined,
    clearSelection: () => undefined,
  }
}

const env = {
  sinkKind: () => 'memory' as const,
  verifyOrigin: 'https://certinova.pages.dev',
  now: () => new Date(2027, 2, 28),
}
const key: IssuerKey = { provider: sampleKeyProvider(), keyId: null, signedBy: { name: 'M' } }

describe('issue form', () => {
  it('builds the request from the options', () => {
    const form = createIssueForm(
      sources([{ Name: 'Asha', Course: 'Web' }]),
      ref(null),
      () => false,
      env,
    )
    form.format.value = 'png-zip'
    form.pngScale.value = 'print'
    form.endsOn.value = true
    form.endDate.value = '2027-03-01'
    expect(form.endDateError.value).toBe('The end date is before today.')
    expect(form.request()).toBeNull()
    form.endDate.value = '2028-03-31'
    expect(form.request()).toMatchObject({
      format: { type: 'png-zip', scale: 'print' },
      expiryDate: new Date(Date.UTC(2028, 2, 31)),
      key: null,
    })
    expect(form.example.value).toBe('Asha - Hackathon.png')
  })

  it('stays plain without the capability, even with a key', () => {
    const form = createIssueForm(
      sources([{ Name: 'Asha', Course: 'Web' }]),
      shallowRef(key),
      () => false,
      env,
    )
    expect(form.verifiable.value).toBe(false)
    form.hideNames.value = true
    expect(form.request()).toMatchObject({ key: null, hideNames: false })
  })

  it('leaves out verifiable rows whose link is too long, and warns about dense ones', async () => {
    const long = 'x'.repeat(900)
    const dense = 'y'.repeat(560)
    const form = createIssueForm(
      sources([
        { Name: 'Asha', Course: 'Web' },
        { Name: 'Ravi', Course: long },
        { Name: 'Meera', Course: dense },
      ]),
      shallowRef(key),
      () => true,
      env,
    )
    expect(form.verifiable.value).toBe(true)
    await vi.waitFor(() => expect(form.urlIssues.value).toHaveLength(2))
    await nextTick()
    expect(form.urlIssues.value.map((i) => [i.number, i.status])).toEqual([
      [2, 'block'],
      [3, 'warn'],
    ])
    expect(form.issueRows.value.map((row) => row.number)).toEqual([1, 3])
    expect(form.request()).toMatchObject({ key, hideNames: false })
    form.hideNames.value = true
    expect(form.request()?.hideNames).toBe(true)
  })
})
