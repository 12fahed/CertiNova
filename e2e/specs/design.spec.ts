import { createProject } from '../fixtures/app.ts'
import { expect, test } from '../fixtures/test.ts'

test('a starter design: place a field without dragging, then preview it', async ({ page }) => {
  await createProject(page, 'Design spec')
  await page
    .getByRole('region', { name: 'Designs' })
    .getByRole('button', { name: 'New design' })
    .click()
  const dialog = page.getByRole('dialog', { name: 'New design' })
  await dialog.getByLabel('Design name').fill('Course certificate')
  await dialog.getByRole('radio', { name: /Modern completion/ }).click()
  await dialog.getByRole('button', { name: 'Create design' }).click()
  await page.waitForURL(/\/designs\//)

  await expect(
    page.getByRole('img', { name: 'Certificate preview of Course certificate' }),
  ).toBeVisible()
  const layers = page.getByRole('region', { name: 'Layers' })
  await expect(layers.getByRole('button', { name: /Recipient name/ })).toBeVisible()

  // Place the Course field from the Add panel.
  await page.getByRole('region', { name: 'Add' }).getByRole('button', { name: 'Field' }).click()
  await page.getByRole('menuitem', { name: /^Course/ }).click()
  const properties = page.getByTestId('properties')
  await expect(properties.getByLabel('Layer name')).toHaveValue('Course 2')
  const placed = layers.getByRole('button', { name: 'T Course 2 {course}' })
  await expect(placed).toHaveAttribute('aria-pressed', 'true')

  // Position by typing (WCAG 2.5.7: no dragging needed).
  const position = properties.getByRole('group', { name: 'Size and position' })
  const x = position.getByRole('textbox', { name: 'X', exact: true })
  const y = position.getByRole('textbox', { name: 'Y', exact: true })
  await x.fill('20')
  await x.press('Enter')
  await y.fill('150')
  await y.press('Enter')
  await expect(x).toHaveValue('20')
  await expect(y).toHaveValue('150')

  // And with the keyboard on the canvas: Shift+Right moves 10 points (3.5 mm).
  await page.getByTestId('studio-canvas').focus()
  await page.keyboard.press('Shift+ArrowRight')
  await expect(x).toHaveValue('23.5')

  await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible()

  // Preview: sample values until the project has a list.
  await page.getByRole('button', { name: /Sample values/ }).click()
  const picker = page.getByRole('dialog', { name: /Sample values/ })
  await expect(picker.getByRole('button', { name: 'Sample values' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.keyboard.press('Escape')

  // The design survives a reload (saved on this device).
  await page.reload()
  await placed.click()
  await expect(x).toHaveValue('23.5')
})
