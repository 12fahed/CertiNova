// Keyboard and focus guards from the accessibility audit (docs/accessibility.md). Axe itself is
// not run here: it is MPL-2.0, and the repository takes MIT, Apache, BSD and ISC code only.
import type { Locator, Page } from '@playwright/test'
import { createProject, createStarterDesign, openApp, pasteList } from '../fixtures/app.ts'
import { expect, test, usageNoticeButton } from '../fixtures/test.ts'

const ROWS = [
  ['Name', 'Course'],
  ['Avery Sample', 'Robotics'],
  ['Jordan Example', 'Web design'],
]

const isFocused = (target: Locator) => target.evaluate((el) => el === document.activeElement)

/** Presses Tab until `target` has focus, as a keyboard user would. */
async function tabTo(page: Page, target: Locator, limit = 40): Promise<void> {
  for (let presses = 0; presses < limit; presses++) {
    await page.keyboard.press('Tab')
    if (await isFocused(target)) return
  }
  throw new Error(`${target.toString()} not reached in ${limit} presses of Tab`)
}

/** How much of the focused element the usage notice covers, from 0 to 1. */
function coveredByNotice(page: Page): Promise<number> {
  return page.evaluate(() => {
    const notice = document.querySelector('[data-testid=usage-notice]')
    const focused = document.activeElement
    if (!notice || !focused || notice.contains(focused)) return 0
    const a = notice.getBoundingClientRect()
    const b = focused.getBoundingClientRect()
    const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
    return b.width * b.height > 0 ? (width * height) / (b.width * b.height) : 0
  })
}

// The shared fixture clicks the first-run notice away whenever it shows, which moves focus.
// Here it stays until a test puts it away itself.
test.beforeEach(async ({ page }) => {
  await page.removeLocatorHandler(usageNoticeButton(page))
})

/** Home, once the projects and the first-run notice are up; then the notice is put away. */
async function openHome(page: Page): Promise<Locator> {
  await openApp(page)
  const newProject = page.getByRole('main').getByRole('button', { name: 'New project' }).first()
  await expect(newProject).toBeVisible()
  await usageNoticeButton(page).click()
  await expect(page.getByTestId('usage-notice')).toBeHidden()
  return newProject
}

test('the skip link moves focus to the main content', async ({ page }) => {
  const newProject = await openHome(page)
  // A fresh load, so the first Tab starts at the top of the page.
  await page.reload()
  await expect(newProject).toBeVisible()
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  // The fragment is left alone: invite links carry their token there.
  expect(new URL(page.url()).hash).toBe('')
})

test('a dialog takes focus and returns it to its trigger on Escape', async ({ page }) => {
  const trigger = await openHome(page)
  await trigger.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'New project' })
  await expect(dialog.getByLabel('Project name')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('keyboard only: issue PNG images with the usage notice on screen', async ({ page }) => {
  // The first-run notice stays on screen throughout, as it does for a new user.
  await createProject(page, 'Keyboard spec')
  await expect(page.getByTestId('usage-notice')).toBeVisible()
  await createStarterDesign(page, /Modern completion/)
  await pasteList(page, ROWS)
  await page.goto(page.url().replace(/\/recipients\/.*/, ''))

  // A link that replaces the screen leaves focus in the new content, not at the top.
  await page.getByRole('main').getByRole('link', { name: 'Issue a batch' }).first().focus()
  await page.keyboard.press('Enter')
  await page.waitForURL(/\/issue$/)
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page.getByText('All 2 rows are ready to issue.')).toBeVisible()

  const png = page.getByRole('group', { name: 'Download as' }).getByRole('button', {
    name: 'PNG images',
  })
  await tabTo(page, png)
  await page.keyboard.press('Enter')
  await expect(png).toHaveAttribute('aria-pressed', 'true')

  const issue = page.getByRole('button', { name: 'Issue 2 certificates' })
  await tabTo(page, issue)
  expect(await coveredByNotice(page)).toBe(0)
  const download = page.waitForEvent('download')
  await page.keyboard.press('Enter')
  expect((await download).suggestedFilename()).toBe('Keyboard spec.zip')
  await expect(page.getByRole('heading', { name: '2 certificates issued' })).toBeFocused()

  await tabTo(page, page.getByRole('button', { name: 'Done' }))
  await page.keyboard.press('Enter')
  const batches = page.getByRole('region', { name: 'Issued batches' })
  await expect(batches.getByText('Issued batches')).toBeFocused()

  // The last row actions sit where the notice is: each one scrolls clear of it.
  const actions = batches.getByRole('row').nth(1).getByRole('button')
  await expect(actions).toHaveCount(3)
  for (const action of await actions.all()) {
    await tabTo(page, action)
    expect(await coveredByNotice(page), (await action.getAttribute('aria-label')) ?? '').toBe(0)
  }
  await expect(
    batches.getByRole('button', { name: /^Download again batch of Pasted list, / }),
  ).toBeVisible()
})
