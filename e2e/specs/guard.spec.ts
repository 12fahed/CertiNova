import { URLS } from '../setup/env.ts'
import { expect, test } from '../fixtures/test.ts'

// The guard must see what it is there to catch, or a green run proves nothing.
test('the guard catches CSP violations and console errors', async ({ page, guard }) => {
  await page.goto(URLS.verify)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.evaluate(async () => {
    await fetch('https://csp-control.invalid/').catch(() => undefined)
    console.error('guard control')
  })
  await expect.poll(() => guard.problems.some((problem) => problem.startsWith('CSP'))).toBe(true)
  await expect
    .poll(() => guard.problems.some((problem) => problem.includes('guard control')))
    .toBe(true)
  guard.problems.length = 0
})
