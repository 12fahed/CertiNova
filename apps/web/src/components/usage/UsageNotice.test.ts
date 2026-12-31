// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import UsageSection from '@/components/data/UsageSection.vue'
import { usagePlugin } from '@/composables/useUsage.ts'
import { createUsageTracker, type UsageTracker } from '@/lib/usage/index.ts'
import { openTestDatabase, type TestDatabase } from '@/test/database.ts'
import { mountPage } from '@/test/mount.ts'
import { manualTimers, recordingTransport } from '@/test/usage.ts'
import UsageNotice from './UsageNotice.vue'

let db: TestDatabase
let tracker: UsageTracker
let sent: ReturnType<typeof recordingTransport>

beforeEach(async () => {
  db = await openTestDatabase()
  sent = recordingTransport()
  tracker = createUsageTracker({
    source: { platform: 'web', os: 'linux', version: '2.0.0' },
    transport: sent.transport,
    timers: manualTimers().timers,
  })
})
afterEach(async () => {
  document.body.innerHTML = ''
  await db.close()
})

const notice = () => document.querySelector<HTMLElement>('[data-testid="usage-notice"]')
const reserved = () => document.documentElement.style.getPropertyValue('--usage-notice-space')

describe('UsageNotice', () => {
  it('shows on first run, then lets the queued app_opened go out', async () => {
    await tracker.attach(db.data)
    expect(sent.batches).toHaveLength(0)
    await mountPage(UsageNotice, { path: '/', plugins: [usagePlugin(tracker)] })
    await flushPromises()
    expect(notice()?.textContent).toContain(
      'CertiNova counts certificates generated and app opens, anonymously.',
    )
    const link = notice()!.querySelector('a')!
    expect(link.textContent?.trim()).toBe('What we collect')
    expect(link.getAttribute('href')).toBe('/your-data#what-we-count')
    // The page keeps room for it at the bottom.
    expect(reserved()).toMatch(/^\d+px$/)
    await vi.waitFor(() => expect(sent.batches).toHaveLength(1))
    expect(sent.batches[0]!.events.map((event) => event.kind)).toEqual(['app_opened'])
    expect((await db.data.usage.install()).noticeShownAt).not.toBeNull()
  })

  it('stays away once dismissed', async () => {
    await tracker.attach(db.data)
    const { wrapper } = await mountPage(UsageNotice, {
      path: '/',
      plugins: [usagePlugin(tracker)],
    })
    await flushPromises()
    notice()!.querySelector<HTMLButtonElement>('button[aria-label="Dismiss usage notice"]')!.click()
    await flushPromises()
    expect(notice()).toBeNull()
    expect(reserved()).toBe('')
    expect((await db.data.usage.install()).noticeDismissedAt).not.toBeNull()
    wrapper.unmount()

    tracker.detach()
    await tracker.attach(db.data)
    await mountPage(UsageNotice, { path: '/', plugins: [usagePlugin(tracker)] })
    expect(notice()).toBeNull()
  })

  it('renders nothing without a tracker', async () => {
    await mountPage(UsageNotice, { path: '/' })
    expect(notice()).toBeNull()
  })
})

describe('UsageSection', () => {
  it('lists every field an event holds', async () => {
    await mountPage(UsageSection, { path: '/your-data' })
    const section = document.getElementById('what-we-count')!
    const fields = [...section.querySelectorAll('dt')].map((dt) => dt.textContent?.trim())
    expect(fields).toEqual([
      'Event ID',
      'Kind',
      'Count',
      'Format',
      'Platform',
      'OS family',
      'App version',
      'Install ID',
      'Time',
    ])
    expect(section.textContent).toContain('does not store IP addresses')
  })
})
