// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { DesignDocument } from '@certinova/render'
import { createCapabilities } from '@/composables/useCapabilities.ts'
import { starterSourcePlugin } from '@/composables/useStarterSource.ts'
import { sessionKey } from '@/database/session.ts'
import { addElementEdit } from '@/lib/design/add-elements.ts'
import { blankDocument } from '@/lib/design/factories.ts'
import { paperSize } from '@/lib/design/paper.ts'
import { staticStarterSource, type StarterOption } from '@/lib/studio/starter-source.ts'
import { openTestSession } from '@/test/database.ts'
import NewDesignDialog from './NewDesignDialog.vue'

let wrapper: VueWrapper | null = null
let close: (() => Promise<void>) | null = null

afterEach(async () => {
  wrapper?.unmount()
  await close?.()
  wrapper = null
  close = null
  document.body.innerHTML = ''
})

const starter: StarterOption = {
  id: 'test-starter',
  name: 'Test starter',
  description: 'For tests.',
  assets: async () => [
    {
      kind: 'template',
      name: 'test.pdf',
      mime: 'application/pdf',
      bytes: new TextEncoder().encode('%PDF-1.7 test'),
    },
  ],
  createDocument([hash]) {
    const doc = blankDocument(paperSize('letter', 'landscape'), {
      kind: 'pdf',
      asset: hash!,
      page: 0,
    })
    return addElementEdit(doc, 'qr-verify').mutator(doc)
  },
}

async function setup() {
  const test = await openTestSession()
  close = test.close
  const workspaceId = test.session.workspaceId.value!
  const project = await test.db.data.projects.create({ workspaceId, name: 'Hackathon' })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:any(.*)*', component: { render: () => null } }],
  })
  await router.push(`/projects/${project.id}`)
  const open = ref(true)
  const Harness = defineComponent({
    setup: () => () =>
      h(NewDesignDialog, {
        projectId: project.id,
        open: open.value,
        'onUpdate:open': (value: boolean) => (open.value = value),
      }),
  })
  wrapper = mount(Harness, {
    attachTo: document.body,
    global: {
      plugins: [
        router,
        createCapabilities({ platform: 'web' }),
        starterSourcePlugin(staticStarterSource([starter])),
      ],
      provide: { [sessionKey as symbol]: test.session },
    },
  })
  await flushPromises()
  return { ...test, project, router, open }
}

const dialog = () => document.body.querySelector<HTMLElement>('[role="dialog"]')!

function button(label: string): HTMLButtonElement {
  const found = [...dialog().querySelectorAll('button')].find(
    (el) => el.textContent?.trim() === label,
  )
  if (!found) throw new Error(`No button "${label}"`)
  return found
}

function radio(label: string): HTMLInputElement {
  const found = [...dialog().querySelectorAll('label')].find((el) =>
    el.textContent?.includes(label),
  )
  const input = found?.querySelector<HTMLInputElement>('input[type="radio"]')
  if (!input) throw new Error(`No option "${label}"`)
  return input
}

describe('NewDesignDialog', () => {
  it('offers blank, upload and the starters', async () => {
    await setup()
    expect(dialog().textContent).toContain('New design')
    for (const label of [
      'Blank',
      'Upload a template',
      'Test starter',
      'A4 landscape',
      'Custom size',
    ]) {
      expect(dialog().textContent).toContain(label)
    }
  })

  it('creates a blank design and opens it in the studio', async () => {
    const { db, project, router, open } = await setup()
    radio('Letter portrait').click()
    await flushPromises()
    button('Create design').click()
    await flushPromises()

    const [design] = await db.data.designs.list(project.id)
    expect(design?.name).toBe('Untitled design')
    const doc = design!.document as unknown as DesignDocument
    expect(doc.page).toMatchObject({ width: 612, height: 792 })
    expect(doc.fields[0]).toMatchObject({ key: 'name', role: 'name', sample: 'Your Name' })
    expect(router.currentRoute.value.path).toBe(`/projects/${project.id}/designs/${design!.id}`)
    expect(open.value).toBe(false)
  })

  it('needs a file before an upload design can be created', async () => {
    await setup()
    radio('Upload a template').click()
    await flushPromises()
    expect(dialog().textContent).toContain('Choose a template file')
    expect(button('Create design').disabled).toBe(true)
  })

  it('creates a starter design, storing its template and hiding the verify QR when signed out', async () => {
    const { db, project, session } = await setup()
    radio('Test starter').click()
    await flushPromises()
    const name = dialog().querySelector<HTMLInputElement>('input[autocomplete="off"]')!
    expect(name.value).toBe('Test starter')
    button('Create design').click()
    const design = await vi.waitFor(async () => {
      const [created] = await db.data.designs.list(project.id)
      expect(created).toBeDefined()
      return created
    })
    const doc = design!.document as unknown as DesignDocument
    const [asset] = await db.data.assets.list(session.workspaceId.value!, { kind: 'template' })
    expect(doc.page.background).toEqual({ kind: 'pdf', asset: asset!.sha256, page: 0 })
    const qr = doc.elements.find((e) => e.type === 'qr')
    expect(qr).toMatchObject({ kind: 'verify', hidden: true })
  })
})
