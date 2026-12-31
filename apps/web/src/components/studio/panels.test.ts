// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, ref, type Component } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { TooltipProvider } from 'reka-ui'
import type { DesignDocument, Element, LayoutReport } from '@certinova/render'
import { createStudio, provideStudio, type StudioContext } from '@/composables/studio/useStudio.ts'
import { createCapabilities } from '@/composables/useCapabilities.ts'
import { VERIFY_QR_SIGN_IN, verifyQrGuard } from '@/lib/design/verify-qr.ts'
import type { RenderService } from '@/lib/render/render-service.ts'
import { design, NAME, openSession, qr, text } from '@/test/docs.ts'
import AddPanel from './AddPanel.vue'
import LayersPanel from './LayersPanel.vue'
import PropertiesPanel from './PropertiesPanel.vue'

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

const render = { assets: { list: async () => [] } } as unknown as RenderService

async function setup(panel: Component, doc: DesignDocument) {
  const verifiable = ref(false)
  const { store, session } = await openSession(
    doc,
    verifyQrGuard(() => verifiable.value),
  )
  let studio!: StudioContext
  const Harness = defineComponent({
    setup() {
      studio = createStudio({
        projectId: 'p1',
        designId: 'd1',
        store,
        session,
        render,
        editable: ref(true),
        verifiable,
      })
      provideStudio(studio)
      return () => h(TooltipProvider, () => h('div', [h(panel)]))
    },
  })
  wrapper = mount(Harness, {
    attachTo: document.body,
    global: { plugins: [createCapabilities({ platform: 'web' })] },
  })
  await flushPromises()
  return { studio, session }
}

const button = (pattern: RegExp) =>
  [...document.body.querySelectorAll('button')].find((b) =>
    pattern.test(b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''),
  )
const ids = (doc: DesignDocument | null) => doc?.elements.map((e) => e.id)

function verifyQr(id: string, hidden: boolean): Element {
  const { runs: _runs, ...rest } = qr(id, { hidden })
  return { ...rest, kind: 'verify' } as Element
}

describe('LayersPanel', () => {
  it('lists layers top first and selects with Shift for a range', async () => {
    const { studio } = await setup(LayersPanel, design([text('a'), text('b'), text('c')]))
    const rows = [...document.body.querySelectorAll('[data-layer]')]
    expect(rows.map((r) => r.getAttribute('data-layer'))).toEqual(['c', 'b', 'a'])
    const select = (id: string) =>
      document.body.querySelector<HTMLButtonElement>(`[data-layer="${id}"] button`)!
    select('c').click()
    select('a').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))
    await nextTick()
    expect([...studio.selection.ids.value].sort()).toEqual(['a', 'b', 'c'])
    expect(select('b').getAttribute('aria-pressed')).toBe('true')
  })

  it('hides and locks a layer as one undo step each', async () => {
    const { session } = await setup(LayersPanel, design([text('a')]))
    button(/^Hide a$/)!.click()
    button(/^Lock a$/)!.click()
    await nextTick()
    expect(session.document.value!.elements[0]).toMatchObject({ hidden: true, locked: true })
    session.undo()
    expect(session.document.value!.elements[0]).toMatchObject({ hidden: true, locked: false })
  })

  it('blocks showing a verification QR when signed out', async () => {
    const { session } = await setup(LayersPanel, design([verifyQr('v', true)]))
    expect(button(/^Show v$/)).toBeUndefined()
    const blocked = document.body.querySelector(`[aria-label="Show v: ${VERIFY_QR_SIGN_IN}"]`)
    expect(blocked?.tagName).toBe('BUTTON')
    expect(blocked?.getAttribute('aria-disabled')).toBe('true')
    ;(blocked as HTMLButtonElement).click()
    expect(session.document.value!.elements[0]!.hidden).toBe(true)
  })

  it('renames inline with F2 and Enter', async () => {
    const { session } = await setup(LayersPanel, design([text('a')]))
    const row = document.body.querySelector<HTMLButtonElement>('[data-layer="a"] button')!
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }))
    await nextTick()
    const input = document.body.querySelector<HTMLInputElement>('[data-rename="a"]')!
    input.value = 'Heading'
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect(session.document.value!.elements[0]!.name).toBe('Heading')
  })

  it('counts layout issues in a summary badge', async () => {
    const { studio } = await setup(LayersPanel, design([text('a'), text('b')]))
    studio.layout.value = {
      report: {
        overflows: [{ elementId: 'a', size: 10 }],
        fallbacks: [],
        substitutions: [],
        missingPhotos: [],
        missingAssets: [{ elementId: 'b', asset: 'x' }],
      } as unknown as LayoutReport,
    } as never
    await nextTick()
    expect(document.body.querySelector('[data-testid="issues-summary"]')?.textContent).toMatch(
      /2 issues/,
    )
  })
})

describe('AddPanel', () => {
  it('adds text in view and selects it', async () => {
    const { studio, session } = await setup(AddPanel, design([text('a')]))
    button(/^Text$/)!.click()
    await nextTick()
    const added = session.document.value!.elements.at(-1)!
    expect(ids(session.document.value)).toHaveLength(2)
    expect(added.type).toBe('text')
    expect(studio.selection.ids.value).toEqual([added.id])
  })

  it('offers the verification QR only with the capability', async () => {
    await setup(AddPanel, design([]))
    const trigger = button(/QR code/)!
    trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
    trigger.click()
    await flushPromises()
    const item = [...document.body.querySelectorAll('[role="menuitem"]')].find((i) =>
      /Verification QR/.test(i.textContent ?? ''),
    )
    expect(
      item?.getAttribute('aria-disabled') ?? item?.getAttribute('data-disabled'),
    ).not.toBeNull()
    expect(item?.textContent).toMatch(/Sign in to add a verification QR/)
  })
})

describe('PropertiesPanel', () => {
  const doc = () =>
    design(
      [
        text('t', {
          name: 'Title',
          runs: [{ text: 'Dear ' }, { field: 'name' }],
          fit: 'shrink',
          minSize: 12,
        }),
      ],
      [NAME],
    )

  it('shows field chips and switches fit modes', async () => {
    const { studio, session } = await setup(PropertiesPanel, doc())
    studio.selection.set(['t'])
    await flushPromises()
    const editor = document.body.querySelector('[data-testid="run-editor"]')!
    expect(editor.querySelector('[data-chip]')?.textContent).toBe('Name')
    const wrap = [...document.body.querySelectorAll('[role="radio"]')].find(
      (r) => r.textContent?.trim() === 'Wrap',
    ) as HTMLElement
    wrap.click()
    await nextTick()
    expect(session.document.value!.elements[0]).toMatchObject({ fit: 'wrap' })
  })

  it('warns when the text does not fit', async () => {
    const { studio } = await setup(PropertiesPanel, doc())
    studio.selection.set(['t'])
    studio.layout.value = {
      report: {
        overflows: [{ elementId: 't', size: 12 }],
        fallbacks: [],
        substitutions: [],
        missingPhotos: [],
        missingAssets: [],
      } as unknown as LayoutReport,
    } as never
    await flushPromises()
    expect(document.body.querySelector('[data-testid="properties"]')?.textContent).toMatch(
      /Doesn't fit at 12 pt minimum/,
    )
  })
})
