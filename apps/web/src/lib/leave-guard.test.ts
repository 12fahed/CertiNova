// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { attachLeaveGuard, createLeaveGuard, type LeaveBlocker } from './leave-guard.ts'

const Blank = { template: '<div />' }
const detachers: Array<() => void> = []

afterEach(() => {
  detachers.splice(0).forEach((detach) => detach())
})

async function setup(): Promise<{ router: Router; guard: ReturnType<typeof createLeaveGuard> }> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/projects/:id', component: Blank },
      { path: '/projects/:id/design', component: Blank },
    ],
  })
  const guard = createLeaveGuard()
  detachers.push(attachLeaveGuard(router, guard))
  await router.push('/projects/p1/design')
  return { router, guard }
}

describe('leave guard', () => {
  it('lets navigation through when nothing is at stake', async () => {
    const { router } = await setup()
    await router.push('/')
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('asks before leaving unsaved work and stays when told to', async () => {
    const { router, guard } = await setup()
    guard.register(() => ({ kind: 'unsaved' }))

    const navigation = router.push('/projects/p1')
    await vi.waitFor(() => expect(guard.prompt.value?.blocker.kind).toBe('unsaved'))
    guard.answer(false)
    await navigation

    expect(router.currentRoute.value.path).toBe('/projects/p1/design')
    expect(guard.prompt.value).toBeNull()
  })

  it('leaves after the user confirms', async () => {
    const { router, guard } = await setup()
    guard.register(() => ({ kind: 'unsaved' }))

    const navigation = router.push('/')
    await vi.waitFor(() => expect(guard.prompt.value).not.toBeNull())
    guard.answer(true)
    await navigation

    expect(router.currentRoute.value.path).toBe('/')
  })

  it('prefers a running batch and cancels it before leaving', async () => {
    const { router, guard } = await setup()
    const cancel = vi.fn()
    guard.register(() => ({ kind: 'unsaved' }))
    guard.register(() => ({ kind: 'batch', detail: '3 of 10 drawn.', onLeave: cancel }))

    const navigation = router.push('/')
    await vi.waitFor(() => expect(guard.prompt.value?.blocker.kind).toBe('batch'))
    expect(guard.prompt.value?.blocker.detail).toBe('3 of 10 drawn.')
    guard.answer(true)
    await navigation

    expect(cancel).toHaveBeenCalledOnce()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('ignores query and hash changes on the same screen', async () => {
    const { router, guard } = await setup()
    guard.register(() => ({ kind: 'unsaved' }))
    await router.push('/projects/p1/design?d=winner')
    expect(guard.prompt.value).toBeNull()
    expect(router.currentRoute.value.query['d']).toBe('winner')
  })

  it('stops asking once the source unregisters', async () => {
    const { router, guard } = await setup()
    const unregister = guard.register(() => ({ kind: 'unsaved' }))
    unregister()
    await router.push('/')
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('reads sources live, so a saved screen leaves freely', async () => {
    const { router, guard } = await setup()
    let blocker: LeaveBlocker | null = { kind: 'unsaved' }
    guard.register(() => blocker)
    blocker = null
    await router.push('/')
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('blocks closing the tab only while something is at stake', async () => {
    const { guard } = await setup()
    const fire = (): boolean => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(fire()).toBe(false)
    const unregister = guard.register(() => ({ kind: 'unsaved' }))
    expect(fire()).toBe(true)
    unregister()
  })

  it('lets the tab close when saved work only has problems', async () => {
    const { guard } = await setup()
    const event = new Event('beforeunload', { cancelable: true })
    const unregister = guard.register(() => ({
      kind: 'problems',
      detail: '1 row is missing a name.',
    }))
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    unregister()
  })
})
