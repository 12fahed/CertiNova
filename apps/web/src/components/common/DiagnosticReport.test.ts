// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, provide } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { toStored } from '@/lib/studio/design-store.ts'
import { createCapabilities } from '@/composables/useCapabilities.ts'
import { sessionKey } from '@/database/session.ts'
import { appErrors } from '@/lib/diagnostics/error-log.ts'
import { testDesign } from '@/lib/generate/testing.ts'
import { openTestSession } from '@/test/database.ts'
import DiagnosticReport from './DiagnosticReport.vue'

let wrapper: VueWrapper | null = null
let close: (() => Promise<void>) | null = null
afterEach(async () => {
  wrapper?.unmount()
  await close?.()
  wrapper = null
  close = null
  appErrors.clear()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

function stubClipboard(writeText: (text: string) => Promise<void>): void {
  vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({ writeText } as unknown as Clipboard)
}

const button = (label: string) => {
  const found = [...document.body.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )
  if (!found) throw new Error(`No button ${label}`)
  return found
}

describe('DiagnosticReport', () => {
  it('shows the report before copying it, with counts and no personal data', async () => {
    const test = await openTestSession()
    close = test.close
    const { data } = test.db
    const workspaceId = test.session.workspaceId.value!
    const project = await data.projects.create({ workspaceId, name: 'Winter Gala' })
    await data.designs.create({
      projectId: project.id,
      name: 'Gold border',
      document: toStored(testDesign()),
    })
    const list = await data.recipients.createList({
      projectId: project.id,
      name: 'Finalists',
      columns: ['Name', 'Email'],
      rows: [{ Name: 'Asha Rao', Email: 'asha@example.test' }],
    })
    appErrors.record(new Error(`List ${list.id} of “Finalists” for asha@example.test failed`))

    const writeText = vi.fn(async (_text: string) => undefined)
    stubClipboard(writeText)

    const Harness = defineComponent({
      setup() {
        provide(sessionKey, test.session)
        return () => h(DiagnosticReport)
      },
    })
    wrapper = mount(Harness, {
      attachTo: document.body,
      global: { plugins: [createCapabilities({ platform: 'web', auth: 'signed-out' })] },
    })

    button('Copy diagnostic report…').click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-testid=diagnostic-text]')).not.toBeNull(),
    )
    const dialog = document.body.querySelector('[role=dialog]')!
    expect(dialog.textContent).toContain('What’s in it:')
    expect(writeText).not.toHaveBeenCalled()
    const text = document.body.querySelector('[data-testid=diagnostic-text]')!.textContent!
    expect(text).toContain('CertiNova diagnostic report')
    expect(text).toContain('1 personal workspace, 1 project, 1 design, 1 recipient list, 0 batches')
    expect(text).toContain('Open workspace: personal')
    expect(text).toContain('Signed in: no')
    expect(text).toContain('Recent errors (1)')
    for (const secret of [
      'Winter Gala',
      'Gold border',
      'Finalists',
      'Asha',
      'example.test',
      project.id,
      list.id,
      workspaceId,
    ]) {
      expect(text).not.toContain(secret)
    }

    button('Copy report').click()
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith(text)
    expect(dialog.textContent).toContain('Copied. Paste it into your bug report.')
  })

  it('works without a session, and says so when copying fails', async () => {
    stubClipboard(vi.fn(async () => Promise.reject(new Error('denied'))))
    wrapper = mount(DiagnosticReport, { attachTo: document.body })
    button('Copy diagnostic report…').click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[data-testid=diagnostic-text]')).not.toBeNull(),
    )
    const text = document.body.querySelector('[data-testid=diagnostic-text]')!.textContent!
    expect(text).toContain('Platform: unknown')
    expect(text).toContain('On this device\n  unknown')
    button('Copy report').click()
    await flushPromises()
    expect(document.body.textContent).toContain('Couldn’t copy. Select the text above and copy it.')
  })
})
