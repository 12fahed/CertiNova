import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@certinova/storage'
import {
  AUTO_CHECK_KEY,
  CHECK_INTERVAL_MS,
  LAST_CHECK_KEY,
  checkDue,
  createUpdates,
  type AvailableUpdate,
  type DownloadProgress,
  type UpdateService,
} from './updates.ts'

const NOW = Date.UTC(2027, 0, 10, 9)

const update: AvailableUpdate = {
  version: '2.1.0',
  currentVersion: '2.0.0',
  notes: 'Faster exports',
  install: 'install',
  exitsToInstall: false,
}

function memorySettings(initial: Record<string, JsonValue> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    values,
    get: async (key: string) => values.get(key) ?? null,
    set: async (key: string, value: JsonValue) => {
      values.set(key, value)
      return { workspaceId: null, key, value, updatedAt: NOW }
    },
  }
}

function fakeService(found: AvailableUpdate | null | Error = update) {
  const calls: string[] = []
  let finish: (() => void) | null = null
  let report: ((progress: DownloadProgress) => void) | null = null
  const service: UpdateService = {
    async check() {
      calls.push('check')
      if (found instanceof Error) throw found
      return found
    },
    install(onProgress) {
      calls.push('install')
      report = onProgress
      return new Promise((resolve) => (finish = resolve))
    },
    async restart() {
      calls.push('restart')
    },
    async openReleasePage() {
      calls.push('open')
    },
  }
  return {
    service,
    calls,
    progress: (p: DownloadProgress) => report!(p),
    finish: () => finish!(),
  }
}

describe('checkDue', () => {
  it('checks once a day, and again when the clock went back', () => {
    expect(checkDue(null, NOW)).toBe(true)
    expect(checkDue('x', NOW)).toBe(true)
    expect(checkDue(NOW - CHECK_INTERVAL_MS + 1, NOW)).toBe(false)
    expect(checkDue(NOW - CHECK_INTERVAL_MS, NOW)).toBe(true)
    expect(checkDue(NOW + 60_000, NOW)).toBe(true)
  })
})

describe('updates', () => {
  it('checks on start when due, records the time and opens the notice', async () => {
    const { service, calls } = fakeService()
    const settings = memorySettings()
    const updates = createUpdates({ service, now: () => NOW })
    await updates.attach(settings)
    expect(calls).toEqual(['check'])
    expect(updates.autoCheck.value).toBe(true)
    expect(settings.values.get(LAST_CHECK_KEY)).toBe(NOW)
    expect(updates.state.value).toEqual({ kind: 'available', update })
    expect(updates.noticeOpen.value).toBe(true)
  })

  it('does not check twice in a day', async () => {
    const { service, calls } = fakeService()
    const settings = memorySettings({ [LAST_CHECK_KEY]: NOW - 60_000 })
    await createUpdates({ service, now: () => NOW }).attach(settings)
    expect(calls).toEqual([])
  })

  it('never checks on start when turned off, but checks when asked', async () => {
    const { service, calls } = fakeService(null)
    const settings = memorySettings({ [AUTO_CHECK_KEY]: false })
    const updates = createUpdates({ service, now: () => NOW })
    await updates.attach(settings)
    expect(calls).toEqual([])
    expect(updates.autoCheck.value).toBe(false)
    await updates.checkNow()
    expect(calls).toEqual(['check'])
    expect(updates.state.value).toEqual({ kind: 'up-to-date' })
    expect(updates.noticeOpen.value).toBe(false)
  })

  it('stores the setting', async () => {
    const settings = memorySettings()
    const updates = createUpdates({ service: fakeService(null).service, now: () => NOW })
    await updates.attach(settings)
    await updates.setAutoCheck(false)
    expect(settings.values.get(AUTO_CHECK_KEY)).toBe(false)
    expect(updates.autoCheck.value).toBe(false)
  })

  it('keeps quiet when an automatic check fails, and reports a manual one', async () => {
    const { service } = fakeService(new Error('offline'))
    const updates = createUpdates({ service, now: () => NOW })
    await updates.attach(memorySettings())
    expect(updates.state.value).toEqual({ kind: 'idle' })
    expect(updates.noticeOpen.value).toBe(false)
    await updates.checkNow()
    expect(updates.state.value).toEqual({ kind: 'check-failed', message: 'offline' })
  })

  it('downloads only on install, reports progress, then waits for a restart', async () => {
    const fake = fakeService()
    const updates = createUpdates({ service: fake.service, now: () => NOW })
    await updates.attach(memorySettings())
    expect(fake.calls).toEqual(['check'])
    const installing = updates.install()
    fake.progress({ downloaded: 50, total: 100 })
    expect(updates.state.value).toEqual({
      kind: 'downloading',
      update,
      progress: { downloaded: 50, total: 100 },
    })
    fake.finish()
    await installing
    expect(updates.state.value).toEqual({ kind: 'installed', update })
    await updates.checkNow()
    expect(fake.calls).toEqual(['check', 'install'])
    await updates.restart()
    expect(fake.calls).toEqual(['check', 'install', 'restart'])
  })

  it('reports a refused update and lets the person try again', async () => {
    const calls: string[] = []
    const service: UpdateService = {
      check: async () => update,
      install: async () => {
        calls.push('install')
        throw new Error('signature mismatch')
      },
      restart: async () => undefined,
      openReleasePage: async () => undefined,
    }
    const updates = createUpdates({ service, now: () => NOW })
    await updates.checkNow()
    await updates.install()
    expect(updates.state.value).toEqual({
      kind: 'install-failed',
      update,
      message: 'signature mismatch',
    })
    await updates.install()
    expect(calls).toEqual(['install', 'install'])
  })

  it('never installs a copy a package manager owns', async () => {
    const fake = fakeService({ ...update, install: 'release-page' })
    const updates = createUpdates({ service: fake.service, now: () => NOW })
    await updates.checkNow()
    await updates.install()
    await updates.openReleasePage()
    expect(fake.calls).toEqual(['check', 'open'])
  })

  it('closes the notice when dismissed', async () => {
    const updates = createUpdates({ service: fakeService().service, now: () => NOW })
    await updates.checkNow()
    updates.dismiss()
    expect(updates.noticeOpen.value).toBe(false)
    expect(updates.state.value.kind).toBe('available')
  })
})
