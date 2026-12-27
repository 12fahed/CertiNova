// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, provide, ref } from 'vue'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { StorageError } from '@certinova/storage'
import type { CopyProjectOptions } from '@certinova/storage/supabase'
import { sessionKey } from '@/database/session.ts'
import { byText, mountPage } from '@/test/mount.ts'
import { openTeamSession } from '@/test/teams.ts'
import CopyToTeamDialog from './CopyToTeamDialog.vue'

let wrapper: VueWrapper | null = null
let close: (() => Promise<void>) | null = null
afterEach(async () => {
  wrapper?.unmount()
  await close?.()
  wrapper = null
  document.body.innerHTML = ''
})

async function setup(role: 'editor' | 'viewer' = 'editor') {
  const env = await openTeamSession({ role })
  close = env.close
  const project = { id: 'project-1', name: 'Gala night' }
  const Page = defineComponent({
    setup() {
      const open = ref(true)
      return () =>
        h(CopyToTeamDialog, {
          open: open.value,
          project,
          'onUpdate:open': (v: boolean) => (open.value = v),
        })
    },
  })
  const mounted = await mountPage(Page, {
    path: '/',
    plugins: [env.host],
    provide: () => provide(sessionKey, env.session),
  })
  wrapper = mounted.wrapper
  return { ...mounted, env }
}

const submit = () => byText(document.body, 'button', /^Copy to team$/)!

describe('CopyToTeamDialog', () => {
  it('copies to a team the user edits, shows progress, then opens the copy', async () => {
    const { env, router } = await setup()
    let finish: () => void = () => undefined
    vi.mocked(env.accounts.copyProject).mockImplementation(
      (_source, _id, _team, options?: CopyProjectOptions) =>
        new Promise((resolve) => {
          options?.onProgress?.({ phase: 'photos', done: 3, total: 8 })
          finish = () =>
            resolve({
              project: { id: 'copy-1' } as never,
              designs: 2,
              lists: 1,
              rows: 40,
              photos: 5,
              assets: 1,
            })
        }),
    )
    expect(document.body.textContent).toContain('Issued batches stay on this device')
    expect(byText(document.body, 'label', /Riverside Institute/)?.textContent).toContain('Editor')
    submit().click()
    await flushPromises()
    expect(document.body.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe(
      '3',
    )
    expect(document.body.textContent).toContain('Uploading photos · 3 of 8')
    expect(env.accounts.copyProject).toHaveBeenCalledWith(
      env.session.device,
      'project-1',
      env.team.id,
      expect.anything(),
    )

    finish()
    await flushPromises()
    expect(document.body.textContent).toContain('Copied 2 designs, 1 recipient list, 5 photos.')
    byText(document.body, 'button', /Open the copy/)!.click()
    await flushPromises()
    expect(env.session.workspaceId.value).toBe(env.team.id)
    expect(router.currentRoute.value.path).toBe('/projects/copy-1')
  })

  it('shows a limit error and stays open', async () => {
    const { env } = await setup()
    vi.mocked(env.accounts.copyProject).mockRejectedValue(
      new StorageError('limit', 'x', { reason: 'recipient_row_limit' }),
    )
    submit().click()
    await flushPromises()
    expect(document.body.querySelector('[role="alert"]')?.textContent).toMatch(
      /50,000 recipient rows/,
    )
  })

  it('offers no team where the user is only a viewer', async () => {
    await setup('viewer')
    expect(document.body.textContent).toContain('You aren’t an editor in any team yet.')
    expect(submit().hasAttribute('disabled')).toBe(true)
  })
})
