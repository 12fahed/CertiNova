import type { Page } from '@playwright/test'
import {
  createProject,
  createStarterDesign,
  pasteList,
  saveDownload,
  unzip,
  verifyLinkIn,
} from '../fixtures/app.ts'
import { expect, test } from '../fixtures/test.ts'

const ROWS = [
  ['Name', 'Course'],
  ['Avery Sample', 'Robotics'],
  ['Jordan Example', 'Web design'],
]
const PDF = '%PDF-'
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

async function projectWithList(page: Page, name: string): Promise<string> {
  const project = await createProject(page, name)
  await createStarterDesign(page, /Modern completion/)
  await page.goto(page.url())
  await pasteList(page, ROWS)
  await page.goto(page.url().replace(/\/recipients\/.*/, '/issue'))
  await expect(page.getByText('All 2 rows are ready to issue.')).toBeVisible()
  return project
}

async function issue(page: Page, format: 'ZIP of PDFs' | 'PNG images') {
  await page
    .getByRole('group', { name: 'Download as' })
    .getByRole('button', { name: format })
    .click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Issue 2 certificates' }).click()
  const file = await download
  await expect(page.getByTestId('run-result')).toContainText('2 certificates issued')
  return { name: file.suggestedFilename(), files: unzip(await saveDownload(file)) }
}

test('plain ZIP of PDFs and of PNG images', async ({ page }) => {
  await projectWithList(page, 'Generate spec')

  const pdfs = await issue(page, 'ZIP of PDFs')
  expect(pdfs.name).toBe('Generate spec.zip')
  expect(Object.keys(pdfs.files).sort()).toEqual([
    'Avery Sample - Generate spec.pdf',
    'Jordan Example - Generate spec.pdf',
  ])
  for (const bytes of Object.values(pdfs.files)) {
    expect(Buffer.from(bytes.subarray(0, 5)).toString('latin1')).toBe(PDF)
    // Plain certificates carry no verify link.
    expect(verifyLinkIn(bytes)).toBeNull()
  }

  const pngs = await issue(page, 'PNG images')
  expect(Object.keys(pngs.files).sort()).toEqual([
    'Avery Sample - Generate spec.png',
    'Jordan Example - Generate spec.png',
  ])
  for (const bytes of Object.values(pngs.files)) {
    expect(Buffer.from(bytes.subarray(0, 8)).equals(PNG)).toBe(true)
  }

  const batches = page.getByRole('region', { name: 'Issued batches' })
  // A header row and one row per batch.
  await expect(batches.getByRole('row')).toHaveCount(3)
})

test('test export: SAMPLE certificates that the verify page calls samples', async ({ page }) => {
  await projectWithList(page, 'Sample spec')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Test export' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('Test export - Sample spec.zip')
  const files = unzip(await saveDownload(file))
  expect(Object.keys(files)).toHaveLength(2)
  // Test exports are not kept as batches.
  await expect(page.getByRole('region', { name: 'Issued batches' })).toContainText(
    'Nothing issued yet',
  )

  const link = verifyLinkIn(Object.values(files)[0]!)
  expect(link).not.toBeNull()
  await page.goto(link!)
  await expect(page.getByTestId('status-card')).toContainText(/sample/i)
})
