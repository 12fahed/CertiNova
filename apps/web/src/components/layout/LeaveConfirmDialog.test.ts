// @vitest-environment happy-dom
/* eslint-disable vue/one-component-per-file -- small test harness components */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref, type Ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { leaveGuardPlugin, useLeaveGuard } from '@/composables/useLeaveGuard.ts'
import { attachLeaveGuard, createLeaveGuard } from '@/lib/leave-guard.ts'
import LeaveConfirmDialog from './LeaveConfirmDialog.vue'

let wrapper: VueWrapper | null = null
let detach: (() => void) | null = null

afterEach(() => {
  wrapper?.unmount()
  detach?.()
  wrapper = null
  detach = null
  document.body.innerHTML = ''
})

interface Stakes {
  dirty: Ref<boolean>
  running: Ref<boolean>
  problems: Ref<string | null>
  cancel: () => void
}

async function setup(): Promise<{ router: ReturnType<typeof createRouter>; stakes: Stakes }> {
  const stakes: Stakes = {
    dirty: ref(false),
    running: ref(false),
    problems: ref(null),
    cancel: vi.fn(),
  }
  const Focus = defineComponent({
    setup() {
      useLeaveGuard({
        dirty: stakes.dirty,
        running: stakes.running,
        problems: stakes.problems,
        onCancelBatch: stakes.cancel,
      })
      return () => h('p', 'Focus screen')
    },
  })
  const Home = defineComponent({ render: () => h('p', 'Home') })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Home },
      { path: '/focus', component: Focus },
    ],
  })
  const guard = createLeaveGuard()
  detach = attachLeaveGuard(router, guard)
  const Harness = defineComponent({ render: () => [h(RouterView), h(LeaveConfirmDialog)] })
  wrapper = mount(Harness, {
    attachTo: document.body,
    global: { plugins: [router, leaveGuardPlugin(guard)] },
  })
  await router.push('/focus')
  await flushPromises()
  return { router, stakes }
}

function dialog(): HTMLElement | null {
  return document.body.querySelector('[role="alertdialog"]')
}

function button(label: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll('button')].find(
    (el) => el.textContent?.trim() === label,
  )
  if (!found) throw new Error(`No button "${label}"`)
  return found
}

describe('LeaveConfirmDialog', () => {
  it('does not appear when there is nothing to lose', async () => {
    const { router } = await setup()
    await router.push('/')
    await flushPromises()
    expect(dialog()).toBeNull()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('keeps the user on the screen when they choose to stay', async () => {
    const { router, stakes } = await setup()
    stakes.dirty.value = true

    const navigation = router.push('/')
    await vi.waitFor(() => expect(dialog()?.textContent).toContain('Leave this step?'))
    button('Keep editing').click()
    await navigation
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/focus')
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('leaves when the user confirms', async () => {
    const { router, stakes } = await setup()
    stakes.dirty.value = true

    const navigation = router.push('/')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    button('Leave').click()
    await navigation

    expect(router.currentRoute.value.path).toBe('/')
  })

  it('warns that leaving cancels a running batch', async () => {
    const { router, stakes } = await setup()
    stakes.dirty.value = true
    stakes.running.value = true

    const navigation = router.push('/')
    await vi.waitFor(() => expect(dialog()?.textContent).toContain('Stop issuing and leave?'))
    expect(dialog()?.textContent).toContain('Leaving cancels this batch.')
    button('Cancel batch and leave').click()
    await navigation

    expect(stakes.cancel).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('asks before leaving a list that still has problems', async () => {
    const { router, stakes } = await setup()
    stakes.problems.value =
      'Your edits are saved. 2 rows still have no course, so they cannot be issued until you fix them.'

    const navigation = router.push('/')
    await vi.waitFor(() => expect(dialog()?.textContent).toContain('Leave this list?'))
    expect(dialog()?.textContent).toContain('Your edits are saved.')
    expect(dialog()?.textContent).toContain('2 rows still have no course')
    button('Keep fixing').click()
    await navigation
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/focus')

    const again = router.push('/')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    button('Leave').click()
    await again
    expect(router.currentRoute.value.path).toBe('/')
  })
})
