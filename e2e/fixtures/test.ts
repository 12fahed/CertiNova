import { test as base, expect, type BrowserContext, type Page } from '@playwright/test'
import { createUser, deleteUser, type TestUser } from './supabase.ts'

export interface Guard {
  /** Console errors, page errors and CSP violations seen so far. */
  readonly problems: string[]
  /** Ignores problems matching this pattern for the rest of the test (expected errors). */
  allow(pattern: RegExp): void
  /** Watches another context's pages too (second user, second browser). */
  watch(context: BrowserContext): Promise<void>
}

interface Fixtures {
  guard: Guard
  /** Makes a throwaway account; deleted after the test, newest first. */
  makeUser: (label: string) => Promise<TestUser>
  /** A second guarded context, for multi-user specs. Closed after the test. */
  newContext: () => Promise<BrowserContext>
}

const CSP_CONSOLE = /content.security.policy|Refused to|violates the following/i

async function watchContext(context: BrowserContext, record: (problem: string) => void) {
  await context.exposeBinding('__e2eViolation', (_source, text: string) => record(`CSP: ${text}`))
  await context.addInitScript(() => {
    // Headless Chromium can't answer the native save dialog; without it the app builds the
    // file in memory and downloads it, as in Firefox.
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
    document.addEventListener('securitypolicyviolation', (event) => {
      const report = `${event.effectiveDirective} blocked ${event.blockedURI} at ${event.sourceFile}:${event.lineNumber}`
      void (window as unknown as { __e2eViolation(text: string): Promise<void> }).__e2eViolation(
        report,
      )
    })
  })
  const watchPage = (page: Page) => {
    page.on('console', (message) => {
      const text = message.text()
      if (CSP_CONSOLE.test(text)) record(`CSP console: ${text}`)
      else if (message.type() === 'error') {
        // "Failed to load resource" names the resource only in its location.
        const resource = message.location().url
        record(`console error on ${page.url()}: ${text}${resource ? ` (${resource})` : ''}`)
      }
    })
    page.on('pageerror', (error) => record(`page error on ${page.url()}: ${error.message}`))
  }
  context.pages().forEach(watchPage)
  context.on('page', watchPage)
}

/** The first-run usage notice's close button: it can show any time after the local database opens. */
export const usageNoticeButton = (page: Page) =>
  page.getByRole('button', { name: 'Dismiss usage notice' })

/** Dismisses the usage notice whenever it gets in the way of an action. */
const dismissUsageNotice = (page: Page) =>
  page.addLocatorHandler(usageNoticeButton(page), (button) => button.click())

export const test = base.extend<Fixtures>({
  page: async ({ page }, use) => {
    await dismissUsageNotice(page)
    await use(page)
  },

  guard: [
    async ({ context }, use) => {
      const problems: string[] = []
      const allowed: RegExp[] = []
      const record = (problem: string) => {
        if (!allowed.some((pattern) => pattern.test(problem))) problems.push(problem)
      }
      const guard: Guard = {
        problems,
        allow: (pattern) => allowed.push(pattern),
        watch: (other) => watchContext(other, record),
      }
      await watchContext(context, record)
      await use(guard)
      expect(problems, 'console errors, page errors or CSP violations').toEqual([])
    },
    { auto: true },
  ],

  // eslint-disable-next-line no-empty-pattern
  makeUser: async ({}, use) => {
    const users: TestUser[] = []
    await use(async (label) => {
      const user = await createUser(label)
      users.push(user)
      return user
    })
    for (const user of users.reverse()) await deleteUser(user)
  },

  newContext: async ({ browser, guard, locale, timezoneId, viewport, colorScheme }, use) => {
    const contexts: BrowserContext[] = []
    await use(async () => {
      const context = await browser.newContext({
        ...(locale ? { locale } : {}),
        ...(timezoneId ? { timezoneId } : {}),
        ...(colorScheme ? { colorScheme } : {}),
        viewport,
        acceptDownloads: true,
      })
      await guard.watch(context)
      context.on('page', (page) => void dismissUsageNotice(page))
      contexts.push(context)
      return context
    })
    for (const context of contexts) await context.close()
  },
})

export { expect }
