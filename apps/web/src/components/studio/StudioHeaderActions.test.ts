// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { TooltipProvider } from 'reka-ui'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createRowPreview, provideRowPreview } from '@/composables/studio/useRowPreview.ts'
import { createStudio, provideStudio, type StudioContext } from '@/composables/studio/useStudio.ts'
import { addElementEdit } from '@/lib/design/add-elements.ts'
import { blankDocument } from '@/lib/design/factories.ts'
import { paperSize } from '@/lib/design/paper.ts'
import type { RenderService } from '@/lib/render/render-service.ts'
import { createPositionMemory } from '@/lib/rows/navigation.ts'
import { createDesignSession } from '@/lib/studio/design-session.ts'
import { memoryDesignStore } from '@/test/design-store.ts'
import StudioHeaderActions from './StudioHeaderActions.vue'

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

async function setup(editable = true) {
  const store = memoryDesignStore(blankDocument(paperSize('a4', 'landscape')))
  const session = createDesignSession('d1', store, { autosaveDelay: 60_000 })
  await session.load()
  let studio!: StudioContext
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:any(.*)*', component: { render: () => null } }],
  })
  const Harness = defineComponent({
    setup() {
      studio = createStudio({
        projectId: 'p1',
        designId: 'd1',
        store,
        session,
        render: {} as RenderService,
        editable: ref(editable),
      })
      provideStudio(studio)
      provideRowPreview(
        createRowPreview(studio, {
          designId: 'd1',
          source: { lists: async () => [], page: async () => [], all: async () => [] },
          scanner: { scan: async () => ({ status: 'cancelled' }), cancel() {}, dispose() {} },
          memory: createPositionMemory(),
        }),
      )
      return () => h(TooltipProvider, () => h('div', [h(StudioHeaderActions)]))
    },
  })
  wrapper = mount(Harness, { attachTo: document.body, global: { plugins: [router] } })
  await flushPromises()
  return { studio, store, session, router }
}

const byLabel = (pattern: RegExp) =>
  [...document.body.querySelectorAll('button')].find((b) =>
    pattern.test(b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''),
  )!

const status = () => document.body.querySelector('[role="status"]')?.textContent

describe('StudioHeaderActions', () => {
  it('turns undo and redo on as history allows', async () => {
    const { studio } = await setup()
    expect(byLabel(/^Undo/).disabled).toBe(true)
    expect(byLabel(/^Redo/).disabled).toBe(true)

    const doc = studio.session.document.value!
    studio.edit(addElementEdit(doc, 'text').mutator, { label: 'add Text' })
    await flushPromises()
    expect(byLabel(/^Undo/).disabled).toBe(false)
    expect(byLabel(/^Undo/).getAttribute('aria-label')).toBe('Undo add Text')
    expect(status()).toBe('Saving…')

    byLabel(/^Undo/).click()
    await flushPromises()
    expect(studio.session.document.value).toBe(doc)
    expect(byLabel(/^Redo/).disabled).toBe(false)
    expect(status()).toBe('All changes saved on this device.')
  })

  it('shows a failed save with a way to try again', async () => {
    const { studio, store } = await setup()
    store.fail = true
    studio.edit(addElementEdit(studio.session.document.value!, 'text').mutator, { label: 'add' })
    await studio.session.flush()
    await flushPromises()
    expect(document.body.textContent).toContain('Not saved')
    expect(status()).toBe('The last change could not be saved.')

    store.fail = false
    byLabel(/^Try again$/).click()
    await flushPromises()
    expect(document.body.textContent).not.toContain('Not saved')
    expect(status()).toBe('All changes saved on this device.')
  })

  it('previews sample values until a recipient list is chosen', async () => {
    await setup()
    expect(document.body.querySelector('[data-testid=row-caption]')?.textContent).toContain(
      'Sample values',
    )
    expect(byLabel(/^Previous row$/).disabled).toBe(true)
    expect(byLabel(/^Next row$/).disabled).toBe(true)
  })

  it('disables editing actions in preview-only mode', async () => {
    await setup(false)
    expect(byLabel(/^Save version$/).disabled).toBe(true)
    expect(byLabel(/^Undo/).disabled).toBe(true)
  })

  it('goes back to the project on Done', async () => {
    const { router } = await setup()
    byLabel(/^Done$/).click()
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/projects/p1')
  })
})
