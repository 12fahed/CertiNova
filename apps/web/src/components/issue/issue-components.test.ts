// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import type { Batch } from '@certinova/storage'
import { createCapabilities } from '@/composables/useCapabilities.ts'
import type { GenerateProgress, GenerateResult } from '@/lib/generate/index.ts'
import FileNameField from './FileNameField.vue'
import FormatPicker from './FormatPicker.vue'
import IssuedBatches from './IssuedBatches.vue'
import RunProgress from './RunProgress.vue'
import RunResult from './RunResult.vue'
import SigningOptions from './SigningOptions.vue'

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

const button = (label: string | RegExp) => {
  const found = wrapper!
    .findAll('button')
    .find((b) => (typeof label === 'string' ? b.text() === label : label.test(b.text())))
  if (!found) throw new Error(`No button ${label}`)
  return found
}

describe('FormatPicker', () => {
  it('presses the chosen format and offers sizes for PNG images', async () => {
    wrapper = mount(FormatPicker, {
      props: {
        format: 'pdf-zip',
        scale: 2,
        'onUpdate:format': (value: string) => wrapper!.setProps({ format: value }),
        'onUpdate:scale': (value: string | number) => wrapper!.setProps({ scale: value }),
      },
    })
    expect(button('ZIP of PDFs').attributes('aria-pressed')).toBe('true')
    expect(wrapper.find('[aria-label="Image size"]').exists()).toBe(false)
    await button('PNG images').trigger('click')
    expect(button('PNG images').attributes('aria-pressed')).toBe('true')
    await button('Print (300 dpi)').trigger('click')
    expect(button('Print (300 dpi)').attributes('aria-pressed')).toBe('true')
    await button('One combined PDF').trigger('click')
    expect(wrapper.text()).toContain('Over 500 certificates, the PDF is split into parts in a ZIP.')
    expect(wrapper.find('[aria-label="Save as"]').exists()).toBe(false)
  })

  it('offers a folder or a ZIP on desktop, except for a combined PDF', async () => {
    const folders: boolean[] = []
    wrapper = mount(FormatPicker, {
      global: { plugins: [createCapabilities({ platform: 'desktop' })] },
      props: {
        format: 'pdf-zip',
        scale: 2,
        folder: true,
        'onUpdate:format': (value: string) => wrapper!.setProps({ format: value }),
        'onUpdate:folder': (value: boolean) => {
          folders.push(value)
          void wrapper!.setProps({ folder: value })
        },
      },
    })
    expect(button('PDF files').attributes('aria-pressed')).toBe('true')
    expect(button('Files in a folder').attributes('aria-pressed')).toBe('true')
    await button('One ZIP file').trigger('click')
    expect(folders).toEqual([false])
    await button('One combined PDF').trigger('click')
    expect(wrapper.find('[aria-label="Save as"]').exists()).toBe(false)
  })
})

describe('FileNameField', () => {
  it('shows the example and names tokens that are not fields', async () => {
    wrapper = mount(FileNameField, {
      props: {
        modelValue: '{name} - {project}',
        example: 'Asha Rao - Hackathon.pdf',
        unknown: [],
        extension: 'pdf',
        field: 'course',
      },
    })
    const input = wrapper.get('input')
    expect(wrapper.get('label').text()).toBe('File names')
    expect(input.attributes('aria-describedby')).toContain('-example')
    expect(wrapper.text()).toContain('Example: Asha Rao - Hackathon.pdf')
    expect(wrapper.text()).toContain('or a field, like {course}')
    await wrapper.setProps({ unknown: ['grade', 'team'] })
    expect(wrapper.text()).toContain('{grade}, {team} are not fields, so they stay as typed.')
  })
})

describe('SigningOptions', () => {
  const props = {
    block: 'signed-out' as const,
    endDateError: null,
    min: '2027-03-28',
    endsOn: false,
    endDate: '',
    showImage: true,
  }

  it('says the certificates are plain when there is no signing key', () => {
    wrapper = mount(SigningOptions, { props: { ...props, signedBy: null } })
    expect(wrapper.text()).toContain('These are plain certificates without a verify link.')
    expect(wrapper.text()).toContain('Sign in to issue verifiable certificates.')
    expect(wrapper.text()).not.toContain('Show the certificate image')
    expect(wrapper.text()).not.toContain('Hide names in the QR code')
  })

  it('shows who signs and the verify page option for verifiable batches', async () => {
    wrapper = mount(SigningOptions, {
      props: {
        ...props,
        signedBy: {
          name: 'Meera Kapoor',
          organisation: 'Riverside Institute',
          domain: 'riverside.edu',
        },
        block: null,
        endsOn: true,
        endDateError: 'The end date is before today.',
      },
    })
    expect(wrapper.text()).toContain('Signed by Meera Kapoor for Riverside Institute')
    expect(wrapper.text()).toContain('riverside.edu')
    expect(wrapper.text()).toContain('Show the certificate image on the verify page')
    expect(wrapper.get('input[type=date]').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('[role=alert]').text()).toBe('The end date is before today.')
    expect(wrapper.text()).not.toContain('I may share the uploaded fonts')
    await wrapper.setProps({ needsFontTick: true })
    expect(wrapper.text()).toContain('I may share the uploaded fonts')

    expect(wrapper.text()).toContain('The verify page shows it only to someone who types it.')
    const hide = wrapper
      .findAll('label')
      .find((label) => label.text() === 'Hide names in the QR code')!
      .get('input')
    expect((hide.element as HTMLInputElement).checked).toBe(false)
    await hide.setValue(true)
    expect(wrapper.emitted('update:hideNames')).toEqual([[true]])
  })

  it('points personal projects to a team and links key setup', async () => {
    wrapper = mount(SigningOptions, {
      props: { ...props, signedBy: null, block: 'personal' },
      global: { stubs: { RouterLink: { template: '<a href="/signing"><slot /></a>' } } },
    })
    expect(wrapper.text()).toContain('Verifiable certificates are issued by a team.')
    await button('Copy to team').trigger('click')
    expect(wrapper.emitted('copyToTeam')).toHaveLength(1)
    await wrapper.setProps({ block: 'no-key' })
    expect(wrapper.get('a').text()).toBe('Set up signing')
    await wrapper.setProps({ block: 'unsupported' })
    expect(wrapper.text()).toContain('Use a current Chrome, Edge, Firefox or Safari')
  })
})

describe('RunProgress', () => {
  const progress: GenerateProgress = {
    state: 'running',
    done: 186,
    failed: 0,
    total: 310,
    ratePerSecond: 40,
    secondsLeft: 3,
    threads: 4,
  }

  it('shows count, threads, rate and time left, and pauses, resumes and cancels', async () => {
    wrapper = mount(RunProgress, {
      props: { progress, purpose: 'issue', recent: ['Neha Joshi'], paused: false },
    })
    expect(wrapper.text()).toContain('186 / 310')
    expect(wrapper.get('[role=progressbar]').attributes('aria-valuenow')).toBe('186')
    expect(wrapper.get('[role=status]').text()).toBe(
      '4 threads · about 40 a secondAbout 3 seconds left',
    )
    await button('Pause').trigger('click')
    await button('Cancel').trigger('click')
    expect(Object.keys(wrapper.emitted())).toEqual(expect.arrayContaining(['pause', 'cancel']))
    await wrapper.setProps({ paused: true })
    expect(wrapper.get('[role=status]').text()).toContain('Paused')
    await button('Resume').trigger('click')
    expect(wrapper.emitted('resume')).toHaveLength(1)
  })
})

describe('RunResult', () => {
  const result: GenerateResult = {
    status: 'done',
    rows: [
      {
        index: 0,
        number: 1,
        kind: 'plain',
        name: 'Asha',
        status: 'ok',
        fileName: 'a.pdf',
        photos: [],
      },
      {
        index: 1,
        number: 2,
        kind: 'plain',
        name: 'Ravi',
        status: 'failed',
        fileName: '',
        photos: [],
        failure: { code: 'photo_missing', message: 'No photo for "ravi.png"' },
      },
    ],
    failures: [],
    issued: 1,
    output: { kind: 'file', name: 'Hackathon.zip' },
    elapsedMs: 10,
    threads: 2,
    fellBack: false,
  }

  it('says how many files went into the folder and how many were renamed', () => {
    const output = { kind: 'folder', name: '/home/x/Out', files: 20, renamed: 2 } as const
    wrapper = mount(RunResult, {
      props: { end: { result, output, error: null, batchId: 'b' }, purpose: 'issue' },
    })
    expect(wrapper.text()).toContain('Saved 20 files in /home/x/Out.')
    expect(wrapper.text()).toContain('2 files got a number added')
  })

  it('lists the rows that were not drawn in words', () => {
    wrapper = mount(RunResult, {
      props: {
        end: { result, output: result.output, error: null, batchId: 'b' },
        purpose: 'issue',
      },
    })
    expect(wrapper.text()).toContain('1 certificate issued')
    expect(wrapper.text()).toContain('Saved as Hackathon.zip.')
    expect(wrapper.text()).toContain('1 row was not drawn')
    expect(wrapper.text()).toContain('Row 2RaviNo matching photo')
    expect(wrapper.text()).not.toContain('Save the file again')
  })

  it('says nothing was issued after a cancel', () => {
    wrapper = mount(RunResult, {
      props: {
        end: {
          result: { ...result, status: 'cancelled', rows: [] },
          output: null,
          error: null,
          batchId: 'b',
        },
        purpose: 'issue',
      },
    })
    expect(wrapper.text()).toContain('Batch cancelled')
    expect(wrapper.text()).toContain('Nothing was issued or counted.')
  })
})

describe('IssuedBatches', () => {
  const batch = (patch: Partial<Batch>): Batch => ({
    id: 'b1',
    projectId: 'p',
    designId: 'd',
    designVersionId: 'v',
    recipientListId: 'l',
    keyId: null,
    kind: 'plain',
    status: 'issued',
    rowCount: 34,
    createdAt: Date.UTC(2027, 2, 28),
    updatedAt: 0,
    purgedAt: null,
    options: null,
    ...patch,
  })

  it('offers download again, CSV and delete; purged batches explain why they cannot', async () => {
    const batches = [
      { batch: batch({}), listName: 'Participants', designLabel: 'Main · v2' },
      {
        batch: batch({ id: 'b2', purgedAt: Date.UTC(2027, 5, 1) }),
        listName: 'Old list',
        designLabel: 'Main · v1',
      },
      {
        batch: batch({ id: 'b3', status: 'issuing', kind: 'verifiable' }),
        listName: 'Third',
        designLabel: 'Deleted design',
      },
    ]
    wrapper = mount(IssuedBatches, { props: { batches, busy: false, activeId: null } })
    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]!.text()).toContain('Plain')
    expect(rows[0]!.text()).toContain('Issued')
    const [again, purgedAgain] = wrapper
      .findAll('button')
      .filter((b) => b.text() === 'Download again')
    // Each row's actions name their batch.
    expect(again!.attributes('aria-label')).toMatch(/^Download again batch of Participants, /)
    await again!.trigger('click')
    expect(wrapper.emitted('download')![0]).toEqual([batches[0]!.batch])
    expect(purgedAgain!.attributes('disabled')).toBeDefined()
    const note = rows[1]!.get(`#${purgedAgain!.attributes('aria-describedby')}`)
    expect(note.text()).toContain('The rows were removed on')
    expect(rows[1]!.find('[aria-label^="Recipients CSV"]').exists()).toBe(false)
    expect(rows[2]!.text()).toContain('Interrupted')
    expect(rows[2]!.text()).toContain('Verifiable')

    await rows[0]!.get('[aria-label^="Recipients CSV"]').trigger('click')
    await rows[0]!.get('[aria-label^="Delete batch"]').trigger('click')
    expect(wrapper.emitted('csv')![0]).toEqual([batches[0]!.batch])
    expect(wrapper.emitted('delete')![0]).toEqual([batches[0]!.batch])
  })
})
