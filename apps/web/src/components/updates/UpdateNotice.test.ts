// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import UpdatesSection from '@/components/settings/UpdatesSection.vue'
import { leaveGuardPlugin } from '@/composables/useLeaveGuard.ts'
import { updatesPlugin } from '@/composables/useUpdates.ts'
import { createLeaveGuard, type LeaveGuard } from '@/lib/leave-guard.ts'
import {
  createUpdates,
  type AvailableUpdate,
  type DownloadProgress,
  type UpdateService,
  type Updates,
} from '@/lib/updates/updates.ts'
import { mountPage } from '@/test/mount.ts'
import UpdateNotice from './UpdateNotice.vue'

const NOW = Date.UTC(2027, 0, 10, 9)

const update: AvailableUpdate = {
  version: '2.1.0',
  currentVersion: '2.0.0',
  notes: '## New\n\n- <b>Faster</b> exports <img src=x onerror=alert(1)>',
  install: 'install',
  exitsToInstall: false,
}

function service(found: AvailableUpdate) {
  const calls: string[] = []
  let progress: ((p: DownloadProgress) => void) | null = null
  let finish: (() => void) | null = null
  const fake: UpdateService = {
    check: async () => found,
    install(onProgress) {
      calls.push('install')
      progress = onProgress
      return new Promise((resolve) => (finish = resolve))
    },
    restart: async () => void calls.push('restart'),
    openReleasePage: async () => void calls.push('open'),
  }
  return { fake, calls, progress: (p: DownloadProgress) => progress!(p), finish: () => finish!() }
}

async function mountNotice(updates: Updates, guard: LeaveGuard = createLeaveGuard()) {
  return mountPage(UpdateNotice, {
    path: '/',
    plugins: [updatesPlugin(updates), leaveGuardPlugin(guard)],
  })
}

const notice = () => document.querySelector<HTMLElement>('[data-testid="update-notice"]')
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)

afterEach(() => {
  document.body.innerHTML = ''
})

describe('UpdateNotice', () => {
  it('shows the version and the notes as plain text, and downloads only on Install', async () => {
    const fake = service(update)
    const updates = createUpdates({ service: fake.fake, now: () => NOW })
    await updates.checkNow()
    await mountNotice(updates)
    expect(notice()?.textContent).toContain('CertiNova 2.1.0 is available')
    expect(notice()?.textContent).toContain('You have 2.0.0.')
    const notes = notice()!.querySelector('[data-testid="update-notes"]')!
    expect(notes.textContent).toContain('<b>Faster</b> exports <img src=x onerror=alert(1)>')
    expect(notes.querySelector('b, img')).toBeNull()
    expect(fake.calls).toEqual([])

    button('Install')!.click()
    await flushPromises()
    fake.progress({ downloaded: 2_500_000, total: 10_000_000 })
    await flushPromises()
    const bar = notice()!.querySelector('[role="progressbar"]')!
    expect(bar.getAttribute('aria-valuenow')).toBe('25')
    expect(notice()!.textContent).toContain('Downloading… 2.5 MB of 10 MB')
    expect(button('Later')).toBeUndefined()

    fake.finish()
    await flushPromises()
    expect(notice()!.textContent).toContain('CertiNova 2.1.0 is installed')
    button('Restart now')!.click()
    await flushPromises()
    expect(fake.calls).toEqual(['install', 'restart'])
  })

  it('links to the release page when a package manager owns the app', async () => {
    const fake = service({ ...update, install: 'release-page' })
    const updates = createUpdates({ service: fake.fake, now: () => NOW })
    await updates.checkNow()
    await mountNotice(updates)
    expect(button('Install')).toBeUndefined()
    expect(notice()!.textContent).toContain("Your system's package manager installed this copy.")
    button('Open release page')!.click()
    await flushPromises()
    expect(fake.calls).toEqual(['open'])
  })

  it('asks before a restart ends a running batch', async () => {
    const fake = service(update)
    const updates = createUpdates({ service: fake.fake, now: () => NOW })
    await updates.checkNow()
    const guard = createLeaveGuard()
    guard.register(() => ({ kind: 'batch' }))
    await mountNotice(updates, guard)
    button('Install')!.click()
    fake.finish()
    await flushPromises()
    button('Restart now')!.click()
    await flushPromises()
    expect(guard.prompt.value?.blocker.kind).toBe('batch')
    guard.answer(false)
    await flushPromises()
    expect(fake.calls).toEqual(['install'])
  })

  it('goes away with Later', async () => {
    const updates = createUpdates({ service: service(update).fake, now: () => NOW })
    await updates.checkNow()
    await mountNotice(updates)
    button('Later')!.click()
    await flushPromises()
    expect(notice()).toBeNull()
  })
})

describe('UpdatesSection', () => {
  it('turns the start-up check off and checks on demand', async () => {
    const values = new Map<string, unknown>()
    const settings = {
      get: async (key: string) => (values.get(key) as never) ?? null,
      set: async (key: string, value: never) => {
        values.set(key, value)
        return { workspaceId: null, key, value, updatedAt: NOW }
      },
    }
    let checks = 0
    const fake: UpdateService = {
      check: async () => (checks++, null),
      install: async () => undefined,
      restart: async () => undefined,
      openReleasePage: async () => undefined,
    }
    const updates = createUpdates({ service: fake, now: () => NOW })
    await updates.attach(settings)
    expect(checks).toBe(1)
    await mountPage(UpdatesSection, { path: '/settings', plugins: [updatesPlugin(updates)] })
    const box = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    expect(box.checked).toBe(true)
    box.click()
    await flushPromises()
    expect(values.get('updates.autoCheck')).toBe(false)
    button('Check for updates')!.click()
    await flushPromises()
    expect(checks).toBe(2)
    expect(document.body.textContent).toContain('CertiNova is up to date.')
  })
})
