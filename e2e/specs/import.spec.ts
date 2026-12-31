import { createProject, createStarterDesign, FILES, pasteList } from '../fixtures/app.ts'
import { expect, test } from '../fixtures/test.ts'

test('CSV: columns matched by name, a missing name fixed in the grid', async ({ page }) => {
  const project = await createProject(page, 'Import CSV spec')
  await createStarterDesign(page, /Modern completion/)

  await page
    .getByRole('region', { name: 'Recipient lists' })
    .getByRole('button', { name: 'Add list' })
    .click()
  const dialog = page.getByRole('dialog', { name: 'New recipient list' })
  await dialog.getByLabel('Spreadsheet file').setInputFiles(`${FILES}recipients.csv`)
  await expect(dialog.getByText('3 rows · 3 columns')).toBeVisible()
  const preview = dialog.getByRole('table', { name: 'First rows of the list' })
  await expect(preview.getByRole('row')).toHaveCount(4)
  await dialog.getByLabel('List name').fill('Cohort')
  await dialog.getByRole('button', { name: 'Create list' }).click()
  await page.waitForURL(/\/recipients\//)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Cohort · 3 rows')

  // Column matching: Full name → {name} and Course → {course} by name; Email is not on the design.
  const match = page.getByRole('region', { name: 'Match columns' })
  await expect(match.getByLabel('Field for Full name')).toHaveValue(/name/)
  await expect(match.getByLabel('Field for Email')).toHaveValue('')
  await match.getByLabel('Field for Course').selectOption({ label: 'Not on design' })
  await expect(
    page
      .getByRole('grid', { name: 'Recipients' })
      .getByRole('columnheader', { name: /^Course Actions/ }),
  ).toBeVisible()
  await match.getByLabel('Field for Course').selectOption({ label: 'Course {course}' })

  // Row 2 has no name: it blocks issuing until fixed.
  const checks = page.getByRole('region', { name: 'Checks' })
  await expect(checks).toContainText('1 row has no name. It blocks issuing.')
  const grid = page.getByRole('grid', { name: 'Recipients' })
  const missing = grid
    .getByRole('row', { name: /^Select row 2 / })
    .getByRole('gridcell', { name: 'Click to add' })
  await expect(missing).toHaveAttribute('aria-invalid', 'true')
  // A click opens the cell's editor; Enter saves and moves down.
  await missing.click()
  await page.keyboard.type('Riley Placeholder')
  await page.keyboard.press('Enter')
  await expect(grid.getByRole('row', { name: /^Select row 2 / })).toContainText('Riley Placeholder')
  await expect(checks).not.toContainText('blocks issuing')
  await expect(
    page.getByRole('region', { name: 'Rows' }).getByRole('button', { name: /^Problems/ }),
  ).toHaveText(/Problems\s*0/)

  // The issue step sees all three rows as ready.
  await page.goto(page.url().replace(/\/recipients\/.*/, '/issue'))
  await expect(page.getByText('All 3 rows are ready to issue.')).toBeVisible()
  expect(new URL(page.url()).pathname).toBe(`${project}/issue`)
})

test('paste: names one per line make a list', async ({ page }) => {
  await createProject(page, 'Import paste spec')
  await createStarterDesign(page, /Modern completion/)
  await pasteList(page, [
    ['Name', 'Course'],
    ['Avery Sample', 'Robotics'],
    ['Jordan Example', 'Web design'],
  ])
  const grid = page.getByRole('grid', { name: 'Recipients' })
  await expect(grid.getByRole('row')).toHaveCount(3)
  await expect(grid.getByRole('row', { name: /^Select row 1 / })).toContainText('Avery Sample')
  await expect(
    page.getByRole('region', { name: 'Match columns' }).getByLabel('Field for Name'),
  ).toHaveValue(/name/)
})
