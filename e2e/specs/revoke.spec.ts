import { issueVerifiable } from '../fixtures/issue.ts'
import { expect, test } from '../fixtures/test.ts'

test('revoking one certificate of an issued batch shows it as revoked on the verify page', async ({
  page,
  makeUser,
}) => {
  const user = await makeUser('Revoker')
  const batch = await issueVerifiable(page, user, { project: 'Revoke spec' })
  await page.getByRole('button', { name: 'Done' }).click()

  await page
    .getByRole('region', { name: 'Issued batches' })
    .getByRole('button', { name: 'Certificates' })
    .click()
  const certificates = page.getByRole('dialog')
  await certificates.getByLabel('Select Jordan Example').check()
  await certificates.getByRole('button', { name: 'Revoke selected…' }).click()
  const confirm = page.getByRole('dialog', { name: 'Revoke 1 certificate?' })
  await confirm.getByRole('button', { name: 'Revoke', exact: true }).click()
  await expect(confirm).toBeHidden()
  await expect(certificates.getByRole('row', { name: /Jordan Example/ })).toContainText('Revoked')
  await expect(certificates.getByRole('row', { name: /Avery Sample/ })).toContainText('Valid')

  await page.goto(batch.links['Jordan Example']!)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/revoked/i)
  await page.goto(batch.links['Avery Sample']!)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Certificate verified')
})
