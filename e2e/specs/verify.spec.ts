import type { Page } from '@playwright/test'
import { issueVerifiable } from '../fixtures/issue.ts'
import { URLS } from '../setup/env.ts'
import { expect, test } from '../fixtures/test.ts'

async function upload(page: Page, name: string, bytes: Uint8Array, mimeType: string) {
  await page.goto(URLS.verify)
  // The file input itself, labelled by its card.
  await page
    .getByRole('button', { name: /^Upload PDF or image/ })
    .setInputFiles({ name, mimeType, buffer: Buffer.from(bytes) })
}

const verified = (page: Page) =>
  expect(page.getByRole('heading', { level: 1 })).toHaveText('Certificate verified')

test('verified by link and by PDF upload; a hidden name shows only when typed', async ({
  page,
  makeUser,
}) => {
  const user = await makeUser('Verify issuer')
  const batch = await issueVerifiable(page, user, { project: 'Verify spec', hideNames: true })
  const link = batch.links['Avery Sample']!

  await page.goto(link)
  await verified(page)
  const main = page.getByRole('main')
  await expect(main).toContainText('Awarded to a person whose name is hidden')
  await expect(main).not.toContainText('Avery')
  await expect(main).toContainText(user.name)

  const check = page.getByTestId('name-check')
  const input = check.getByPlaceholder('Type the recipient’s name to check')
  await input.fill('Jordan Example')
  await check.getByRole('button', { name: 'Check name' }).click()
  await expect(check.getByRole('status')).toContainText(/doesn.t match/i)
  await expect(main).not.toContainText('Awarded to Jordan')
  // Case and spacing don't matter.
  await input.fill('  avery   SAMPLE ')
  await check.getByRole('button', { name: 'Check name' }).click()
  await expect(main).toContainText(/Awarded to avery\s+SAMPLE/)

  await upload(
    page,
    'Avery Sample - Verify spec.pdf',
    batch.files['Avery Sample - Verify spec.pdf']!,
    'application/pdf',
  )
  await verified(page)

  // One changed character in the signed part: the signature no longer matches.
  const hash = link.indexOf('#')
  const at = hash + 12
  const tampered = link.slice(0, at) + (link[at] === 'A' ? 'B' : 'A') + link.slice(at + 1)
  await page.goto(tampered)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Certificate not valid')
})

test('verified by PNG upload', async ({ page, makeUser }) => {
  const user = await makeUser('PNG issuer')
  const batch = await issueVerifiable(page, user, { project: 'PNG spec', format: 'PNG images' })
  const name = 'Jordan Example - PNG spec.png'
  expect(batch.links['Jordan Example']).toBeTruthy()
  await upload(page, name, batch.files[name]!, 'image/png')
  await verified(page)
  await expect(page.getByRole('main')).toContainText('Jordan Example')
})
