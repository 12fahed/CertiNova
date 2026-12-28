// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { TeamApi } from '@certinova/directory-client'
import { encodeRecord } from '@certinova/record'
import type { Batch, BatchRow } from '@certinova/storage'
import { createBatchRevocations } from '@/composables/issue/useBatchRevocations.ts'
import type { BatchCertificate } from '@/lib/signing/batch-revocations.ts'
import type { RevocationReader } from '@/lib/signing/revocations.ts'
import BatchCertificatesDialog from './BatchCertificatesDialog.vue'
import IssuedBatches from './IssuedBatches.vue'
import RevokeDialog from './RevokeDialog.vue'

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

const click = async (label: string | RegExp) => {
  const found = [...document.body.querySelectorAll('button')].find((b) =>
    typeof label === 'string' ? b.textContent?.trim() === label : label.test(b.textContent ?? ''),
  )
  if (!found) throw new Error(`No button ${label}`)
  found.click()
  await flushPromises()
}

const KEY = 'ab'.repeat(8)
const ids = [1, 2, 3].map((n) => new Uint8Array(16).fill(n))

const batch = (patch: Partial<Batch> = {}): Batch => ({
  id: 'batch-1',
  projectId: 'p',
  designId: null,
  designVersionId: null,
  recipientListId: null,
  keyId: KEY,
  kind: 'verifiable',
  status: 'issued',
  rowCount: 3,
  options: null,
  createdAt: Date.UTC(2026, 11, 1),
  updatedAt: 0,
  purgedAt: null,
  ...patch,
})

const rows: BatchRow[] = ids.map((id, position) => ({
  id: `r${position}`,
  batchId: 'batch-1',
  position,
  values: { '@name': ['Asha Rao', 'Ravi Kumar', 'Meera Iyer'][position]! },
  record: encodeRecord({
    version: 1,
    id,
    keyId: new Uint8Array(8).fill(0xab),
    issuedOn: 20_000,
    recipient: { kind: 'name', name: 'x' },
    project: 'P',
    fields: {},
    sample: false,
  }),
  signature: new Uint8Array(64),
}))

/** A directory where revocations land on one in-memory list per key. */
function fakeDirectory() {
  const revoked = new Set<string>()
  const key = (id: Uint8Array | string) => (typeof id === 'string' ? id : [...id].join(','))
  const reader: RevocationReader = {
    list: vi.fn(async () => ({ has: (id: Uint8Array) => revoked.has(key(id)) }) as never),
    invalidate: vi.fn(),
  }
  const api = {
    revocations: {
      revoke: vi.fn(async (_keyId: string, list: Uint8Array[]) => {
        list.forEach((id) => revoked.add(key(id)))
        return { keyId: KEY, changed: list.length, sequence: 1 }
      }),
      undo: vi.fn(async (_keyId: string, list: Uint8Array[]) => {
        list.forEach((id) => revoked.delete(key(id)))
        return { keyId: KEY, changed: list.length, sequence: 2 }
      }),
    },
  } as unknown as TeamApi
  return { reader, api, revoked }
}

describe('batch revocations', () => {
  it('counts revoked certificates per batch and revokes, picks and undoes', async () => {
    const directory = fakeDirectory()
    const data = { batches: { rows: vi.fn(async () => rows) } } as never
    const revocations = createBatchRevocations({
      data,
      reader: directory.reader,
      api: () => directory.api,
      canRevoke: () => true,
    })
    const plain = batch({ id: 'plain', kind: 'plain', keyId: null })
    await revocations.refresh([batch(), plain])
    expect([...revocations.counts.value]).toEqual([['batch-1', 0]])

    expect(await revocations.revoke(batch(), [ids[1]!], 'issued_in_error')).toBe(1)
    expect(directory.api.revocations.revoke).toHaveBeenCalledWith(KEY, [ids[1]], 'issued_in_error')
    expect(directory.reader.invalidate).toHaveBeenCalledWith(KEY)
    expect(revocations.counts.value.get('batch-1')).toBe(1)

    const view = await revocations.view(batch())
    expect(view.certificates.map((c) => c.name)).toEqual(['Asha Rao', 'Ravi Kumar', 'Meera Iyer'])
    expect([...view.revoked]).toEqual([view.certificates[1]!.idText])

    await revocations.undo(batch(), [ids[1]!])
    expect(revocations.counts.value.get('batch-1')).toBe(0)
    await revocations.revoke(batch(), null, 'withdrawn')
    expect(revocations.counts.value.get('batch-1')).toBe(3)
  })

  it('cannot revoke without the directory or the role', () => {
    const revocations = createBatchRevocations({
      data: { batches: { rows: vi.fn() } } as never,
      reader: null,
      api: () => null,
      canRevoke: () => true,
    })
    expect(revocations.canRevoke()).toBe(false)
  })
})

describe('revocation UI', () => {
  it('shows the revoked count and the batch actions in the issued list', async () => {
    wrapper = mount(IssuedBatches, {
      props: {
        batches: [
          { batch: batch(), listName: 'Participants', designLabel: 'Main · v1' },
          {
            batch: batch({ id: 'b2', kind: 'plain', keyId: null }),
            listName: 'Others',
            designLabel: 'Main · v1',
          },
        ],
        busy: false,
        activeId: null,
        revoked: new Map([['batch-1', 1]]),
        canRevoke: true,
      },
    })
    expect(wrapper.get('[data-testid=revoked-count]').text()).toBe('1 revoked')
    const revokeButtons = wrapper.findAll('button').filter((b) => b.text() === 'Revoke…')
    expect(revokeButtons).toHaveLength(1)
    await revokeButtons[0]!.trigger('click')
    expect(wrapper.emitted('revoke')?.[0]).toEqual([batch()])
    const certificates = wrapper.findAll('button').find((b) => b.text() === 'Certificates')!
    expect(certificates.attributes('aria-label')).toMatch(/^Certificates of /)
    await certificates.trigger('click')
    expect(wrapper.emitted('certificates')).toHaveLength(1)

    await wrapper.setProps({ canRevoke: false })
    expect(wrapper.findAll('button').filter((b) => b.text() === 'Revoke…')).toHaveLength(0)
  })

  it('asks for a reason from the contract codes', async () => {
    const confirm = vi.fn(async () => undefined)
    wrapper = mount(RevokeDialog, {
      attachTo: document.body,
      props: { open: true, count: 2, confirm, 'onUpdate:open': () => undefined },
    })
    await flushPromises()
    expect(document.body.textContent).toContain('Revoke 2 certificates?')
    const select = document.body.querySelector('select')!
    const label = document.body.querySelector(`label[for="${select.id}"]`)
    expect(label?.textContent).toBe('Reason')
    expect([...select.options].map((o) => o.value)).toEqual([
      'unspecified',
      'issued_in_error',
      'superseded',
      'withdrawn',
      'key_compromise',
      'fraud',
    ])
    select.value = 'superseded'
    select.dispatchEvent(new Event('change'))
    await click('Revoke')
    expect(confirm).toHaveBeenCalledWith('superseded')
  })

  it('lists certificates with status, revokes the picked ones and undoes', async () => {
    const certificates: BatchCertificate[] = ids.map((id, i) => ({
      position: i,
      name: `Person ${i}`,
      id,
      idText: `id${i}`,
      shortId: `SHRT-${i}`,
    }))
    const undo = vi.fn(async () => undefined)
    wrapper = mount(BatchCertificatesDialog, {
      attachTo: document.body,
      props: {
        open: true,
        title: 'Certificates of Participants',
        view: { certificates, revoked: new Set(['id1']) },
        failure: null,
        canRevoke: true,
        undo,
        'onUpdate:open': () => undefined,
      },
    })
    await flushPromises()
    const table = document.body.querySelector('[data-testid=batch-certificates]')!
    expect(table.textContent).toContain('SHRT-0')
    expect(table.textContent).toContain('Revoked')
    const boxes = [...table.querySelectorAll<HTMLInputElement>('tbody input[type=checkbox]')]
    expect(boxes[0]!.getAttribute('aria-label')).toBe('Select Person 0')
    boxes[0]!.click()
    boxes[1]!.click()
    await flushPromises()
    await click('Revoke selected…')
    expect(wrapper.emitted('revoke')?.[0]?.[0]).toEqual([certificates[0]])
    await click('Undo revoke')
    expect(undo).toHaveBeenCalledWith([ids[1]])
    expect(document.body.textContent).toContain('1 certificate valid again.')
  })
})
