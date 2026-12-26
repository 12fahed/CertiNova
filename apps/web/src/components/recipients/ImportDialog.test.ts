// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createCapabilities } from '@/composables/useCapabilities.ts'
import { buildXlsx } from '@/lib/recipients/fixtures/xlsx.ts'
import { createImportClient, pageImportPort } from '@/lib/recipients/import-client.ts'
import { NAME } from '@/test/docs.ts'
import ImportDialog from './ImportDialog.vue'
import type { ImportChoice } from './types.ts'

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

const FIELDS = [NAME, { key: 'course', label: 'Course' }]

function open(props: Record<string, unknown> = {}) {
  const submit = vi.fn(async (_choice: ImportChoice) => {})
  wrapper = mount(ImportDialog, {
    attachTo: document.body,
    props: {
      open: true,
      mode: 'new',
      fields: FIELDS,
      submit,
      // happy-dom has no module workers: parse on the page, as the fallback does.
      client: () => createImportClient(pageImportPort, pageImportPort),
      ...props,
    },
    global: { plugins: [createCapabilities({ platform: 'web' })] },
  })
  return { submit }
}

const body = () => document.body.textContent ?? ''
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!

async function pick(bytes: Uint8Array, name: string): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [new File([new Uint8Array(bytes)], name)],
  })
  input.dispatchEvent(new Event('change'))
  await vi.waitFor(() =>
    expect(document.querySelector('[data-testid=import-counts]')).not.toBeNull(),
  )
}

describe('ImportDialog', () => {
  it('previews a Windows-1252 CSV and creates the list', async () => {
    const { submit } = open()
    await flushPromises()
    // "Name;Course / José Müller;Café" in Windows-1252.
    const bytes = new Uint8Array([
      ...new TextEncoder().encode('Name;Course\nJos'),
      0xe9,
      0x20,
      0x4d,
      0xfc,
      ...new TextEncoder().encode('ller;Caf'),
      0xe9,
      0x0a,
    ])
    await pick(bytes, 'participants.csv')
    expect(body()).toContain('1 row · 2 columns')
    expect(body()).toContain('Encoding windows-1252')
    expect(body()).toContain('separated by semicolon')
    expect(body()).toContain('José Müller')
    expect(body()).toContain('read as Western (Windows-1252)')
    const name = document.querySelector<HTMLInputElement>('input[autocomplete=off]')!
    expect(name.value).toBe('participants')

    button('Create list').click()
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce())
    const choice = submit.mock.calls[0]![0]
    expect(choice).toMatchObject({ kind: 'table', name: 'participants', mode: 'replace' })
    if (choice.kind === 'table') {
      expect(choice.result.table.rows).toEqual([['José Müller', 'Café']])
      expect(choice.result.meta.fileName).toBe('participants.csv')
    }
  })

  it('reads the sheet the user picks from a workbook', async () => {
    open()
    await flushPromises()
    const bytes = buildXlsx([
      { name: 'Staff', rows: [['Name'], ['Kabir']] },
      {
        name: 'Students',
        rows: [
          ['Name', 'Course'],
          ['Isha', 'Web'],
          ['Dev', 'Data'],
        ],
      },
    ])
    await pick(bytes, 'people.xlsx')
    expect(body()).toContain('sheet “Staff”')
    const select = document.querySelector<HTMLSelectElement>('select')!
    expect([...select.options].map((o) => o.value)).toEqual(['Staff', 'Students'])
    select.value = 'Students'
    select.dispatchEvent(new Event('change'))
    await vi.waitFor(() => expect(body()).toContain('2 rows · 2 columns'))
    expect(body()).toContain('sheet “Students”')
  })

  it('reads pasted names and offers the header choice', async () => {
    const { submit } = open()
    await flushPromises()
    button('Paste').click()
    await flushPromises()
    const area = document.querySelector('textarea')!
    area.value = 'Neha Joshi\nArav Gupta\n'
    area.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(body()).toContain('2 rows · 1 column'))
    const toggle = [...document.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].find(
      (box) => box.parentElement?.textContent?.includes('first row has column names'),
    )!
    expect(toggle.checked).toBe(false)
    toggle.click()
    await vi.waitFor(() => expect(body()).toContain('1 row · 1 column'))

    button('Create list').click()
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce())
    expect(submit.mock.calls[0]![0]).toMatchObject({ kind: 'table', name: 'Pasted list' })
  })

  it('explains how to share a sheet that is not public', async () => {
    const fetch = vi.fn(async () => new Response('denied', { status: 403 }))
    open({ fetch })
    await flushPromises()
    button('Google Sheet').click()
    await flushPromises()
    const link = document.querySelector<HTMLInputElement>('input[type=url]')!
    link.value =
      'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit'
    link.dispatchEvent(new Event('input'))
    await flushPromises()
    button('Read sheet').click()
    await vi.waitFor(() => expect(document.querySelector('[role=alert]')).not.toBeNull())
    expect(document.querySelector('[role=alert]')!.textContent).toContain(
      'This sheet is not public. In Google Sheets, open Share',
    )
    expect(fetch).toHaveBeenCalled()
    expect(button('Create list').disabled).toBe(true)
  })

  it('starts an empty list with the design fields as columns', async () => {
    const { submit } = open()
    await flushPromises()
    button('Start empty').click()
    await flushPromises()
    expect(body()).toContain('Name, Course')
    button('Create list').click()
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce())
    expect(submit.mock.calls[0]![0]).toEqual({ kind: 'empty', name: 'Recipients' })
  })

  it('replaces or adds rows when importing again', async () => {
    const { submit } = open({ mode: 'again', columns: ['Name'] })
    await flushPromises()
    expect(button('Start empty')).toBeUndefined()
    await pick(new TextEncoder().encode('Name,Course\nAsha,Web\n'), 'more.csv')
    expect(body()).toContain('New columns: Course')
    const append = document.querySelector<HTMLInputElement>('input[value=append]')!
    append.click()
    await flushPromises()
    button('Add rows').click()
    await vi.waitFor(() => expect(submit).toHaveBeenCalledOnce())
    expect(submit.mock.calls[0]![0]).toMatchObject({ kind: 'table', mode: 'append' })
  })
})
