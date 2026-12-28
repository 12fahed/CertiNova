// Steps through the web app that several specs share. Locators follow what users see: roles,
// labels and text.
import { readFileSync } from 'node:fs'
import { expect, type Download, type Page } from '@playwright/test'
import { unzipSync } from 'fflate'
import { URLS } from '../setup/env.ts'
import type { TestUser } from './supabase.ts'

export const FILES = new URL('../files/', import.meta.url).pathname

/** Opens a page of the web app. The test fixture dismisses the first-run usage notice. */
export async function openApp(page: Page, path = '/'): Promise<void> {
  await page.goto(`${URLS.web}${path}`)
  await expect(page.getByRole('main').first()).toBeVisible()
}

export async function createProject(page: Page, name: string): Promise<string> {
  await openApp(page)
  await page.getByRole('main').getByRole('button', { name: 'New project' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'New project' })
  await dialog.getByLabel('Project name').fill(name)
  await dialog.getByRole('button', { name: 'Create' }).click()
  await page.waitForURL(/\/projects\/[^/]+$/)
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  return new URL(page.url()).pathname
}

/** A design from a starter; returns to the project page. */
export async function createStarterDesign(page: Page, starter: RegExp): Promise<void> {
  await page
    .getByRole('region', { name: 'Designs' })
    .getByRole('button', { name: 'New design' })
    .click()
  await page.getByRole('radio', { name: starter }).click()
  await page.getByRole('button', { name: 'Create design' }).click()
  await page.waitForURL(/\/designs\//)
  await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await page.waitForURL(/\/projects\/[^/]+$/)
}

/** A list from pasted tab-separated rows; ends on the list page. */
export async function pasteList(page: Page, rows: string[][]): Promise<void> {
  await page
    .getByRole('region', { name: 'Recipient lists' })
    .getByRole('button', { name: 'Add list' })
    .click()
  const dialog = page.getByRole('dialog', { name: 'New recipient list' })
  await dialog.getByRole('button', { name: 'Paste' }).click()
  await dialog
    .getByLabel('Paste rows from a spreadsheet, or names one per line')
    .fill(rows.map((row) => row.join('\t')).join('\n'))
  await dialog.getByRole('button', { name: 'Create list' }).click()
  await page.waitForURL(/\/recipients\//)
  await expect(page.getByRole('grid', { name: 'Recipients' })).toBeVisible()
}

export async function signIn(page: Page, user: TestUser): Promise<void> {
  await openApp(page, '/sign-in')
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password', { exact: true }).fill(user.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL((url) => !url.pathname.startsWith('/sign-in'))
  await expect(page.getByRole('button', { name: /Account menu/ })).toBeVisible()
}

/** Switches to the first team in the workspace menu (the account's team of one, unless named). */
export async function openTeam(page: Page, name?: string): Promise<void> {
  await page.getByTestId('workspace-switcher').first().click()
  const option = name
    ? page.getByRole('menuitem', { name: new RegExp(`^${name}`) })
    : page.getByTestId('team-option').first()
  await option.click()
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Members' }),
  ).toBeVisible()
}

/** Sets up device signing for the current team. */
export async function setUpSigning(page: Page): Promise<void> {
  await openApp(page, '/signing')
  const device = page.getByRole('region', { name: 'This device' })
  await device.getByLabel('Name of this device').fill('E2E device')
  await device.getByRole('button', { name: 'Set up signing on this device' }).click()
  await expect(device.getByRole('status').filter({ hasText: 'Signing is set up' })).toBeVisible({
    timeout: 30_000,
  })
}

export async function saveDownload(download: Download): Promise<Buffer> {
  const path = await download.path()
  return readFileSync(path)
}

export function unzip(bytes: Buffer): Record<string, Uint8Array> {
  return unzipSync(new Uint8Array(bytes))
}

/** The verify link a PDF or PNG export carries (in the PDF's link annotation, or PNG text). */
export function verifyLinkIn(bytes: Uint8Array): string | null {
  const text = Buffer.from(bytes).toString('latin1')
  const origin = URLS.verify.replace(/[/.:]/g, (c) => `\\${c}`)
  return new RegExp(`${origin}/#[A-Za-z0-9_.~-]+`).exec(text)?.[0] ?? null
}
