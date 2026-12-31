import { createHash } from 'node:crypto'
import { saveDownload, unzip } from '../fixtures/app.ts'
import { issueVerifiable } from '../fixtures/issue.ts'
import { expect, test } from '../fixtures/test.ts'

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

test('a verifiable batch with hidden names, downloaded again byte for byte', async ({
  page,
  makeUser,
}) => {
  const user = await makeUser('Issuer')
  const batch = await issueVerifiable(page, user, { project: 'Issue spec', hideNames: true })

  expect(Object.keys(batch.files).sort()).toEqual([
    'Avery Sample - Issue spec.pdf',
    'Jordan Example - Issue spec.pdf',
    'Riley Placeholder - Issue spec.pdf',
  ])
  // Every certificate carries a verify link, and a hidden name is not in it.
  expect(Object.keys(batch.links)).toHaveLength(3)
  for (const [name, link] of Object.entries(batch.links)) {
    expect(link).not.toContain(name.split(' ')[0])
  }

  // The account's only team is its team of one; RLS shows it its own batches.
  const stored = await user.client.from('batches').select('kind, options')
  expect(stored.error).toBeNull()
  expect(stored.data).toHaveLength(1)
  expect(stored.data![0]!.kind).toBe('verifiable')
  expect(stored.data![0]!.options).toMatchObject({ hideNames: true })

  // Download again: the same signatures, so the same bytes.
  await page.getByRole('button', { name: 'Done' }).click()
  const batches = page.getByRole('region', { name: 'Issued batches' })
  await batches.getByRole('button', { name: 'Download again' }).click()
  const dialog = page.getByRole('dialog', { name: 'Download again' })
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download', exact: true }).click()
  const again = await saveDownload(await download)
  expect(sha256(again)).toBe(sha256(batch.zip))
  const files = unzip(again)
  for (const [name, bytes] of Object.entries(batch.files)) {
    expect(sha256(files[name]!), name).toBe(sha256(bytes))
  }
})
