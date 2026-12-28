// A team project with a starter design and a list, issued as a verifiable batch.
import { expect, type Page } from '@playwright/test'
import {
  createProject,
  createStarterDesign,
  openTeam,
  pasteList,
  saveDownload,
  setUpSigning,
  signIn,
  unzip,
  verifyLinkIn,
} from './app.ts'
import type { TestUser } from './supabase.ts'

export const RECIPIENTS = [
  ['Name', 'Course'],
  ['Avery Sample', 'Robotics'],
  ['Jordan Example', 'Web design'],
  ['Riley Placeholder', 'Data science'],
]

export interface IssueOptions {
  readonly project: string
  readonly hideNames?: boolean
  readonly showImage?: boolean
  readonly format?: 'ZIP of PDFs' | 'PNG images'
}

export interface IssuedBatch {
  readonly projectPath: string
  readonly zip: Buffer
  readonly files: Record<string, Uint8Array>
  /** Verify link per recipient name. */
  readonly links: Record<string, string>
}

/** Signs in, opens the team of one, sets up signing and prepares a project ready to issue. */
export async function prepareTeamProject(page: Page, user: TestUser, project: string) {
  await signIn(page, user)
  await openTeam(page)
  await setUpSigning(page)
  const projectPath = await createProject(page, project)
  await createStarterDesign(page, /Modern completion/)
  await pasteList(page, RECIPIENTS)
  await page.goto(page.url().replace(/\/recipients\/.*/, '/issue'))
  await expect(
    page.getByText(`All ${RECIPIENTS.length - 1} rows are ready to issue.`),
  ).toBeVisible()
  await expect(page.getByText('Signed by')).toBeVisible()
  return projectPath
}

export async function issueVerifiable(
  page: Page,
  user: TestUser,
  options: IssueOptions,
): Promise<IssuedBatch> {
  const projectPath = await prepareTeamProject(page, user, options.project)
  await page
    .getByRole('group', { name: 'Download as' })
    .getByRole('button', { name: options.format ?? 'ZIP of PDFs' })
    .click()
  await page
    .getByLabel('Show the certificate image on the verify page')
    .setChecked(options.showImage ?? false)
  await page.getByLabel('Hide names in the QR code').setChecked(options.hideNames ?? false)
  const download = page.waitForEvent('download')
  const count = RECIPIENTS.length - 1
  await page.getByRole('button', { name: `Issue ${count} certificates` }).click()
  const zip = await saveDownload(await download)
  await expect(page.getByRole('region', { name: `${count} certificates issued` })).toBeVisible()
  const files = unzip(zip)
  const links: Record<string, string> = {}
  for (const [name, bytes] of Object.entries(files)) {
    const link = verifyLinkIn(bytes)
    if (link) links[name.split(' - ')[0]!] = link
  }
  return { projectPath, zip, files, links }
}
