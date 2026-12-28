import type { Page } from '@playwright/test'
import { createProject, createStarterDesign, openApp, openTeam, signIn } from '../fixtures/app.ts'
import type { TestUser } from '../fixtures/supabase.ts'
import { expect, test } from '../fixtures/test.ts'

async function inviteLink(page: Page, role: 'Editor' | 'Viewer'): Promise<string> {
  await openApp(page, '/members')
  const invite = page.getByRole('region', { name: 'Invite people' })
  await invite.getByLabel('Invite as').selectOption({ label: role })
  await invite.getByRole('button', { name: 'Create invite link' }).click()
  const link = await invite.getByLabel(`Invite link for one ${role.toLowerCase()}`).inputValue()
  await invite.getByRole('button', { name: 'Done' }).click()
  return link
}

async function join(page: Page, user: TestUser, link: string, role: string, team: string) {
  await signIn(page, user)
  await page.goto(link)
  await page.getByRole('button', { name: `Join as ${role}` }).click()
  await page.waitForURL((url) => url.pathname !== '/invite')
  await expect(page.getByTestId('workspace-switcher').first()).toContainText(team)
}

test('owner invites an editor and a viewer; locks, roles and account deletion', async ({
  page,
  guard,
  makeUser,
  newContext,
}) => {
  const owner = await makeUser('Owner')
  const editor = await makeUser('Editor')
  const viewer = await makeUser('Viewer')
  const team = owner.name

  await test.step('owner makes a team project and two invite links', async () => {
    await signIn(page, owner)
    await openTeam(page)
    await createProject(page, 'Team spec')
    await createStarterDesign(page, /Modern completion/)
  })
  const projectPath = new URL(page.url()).pathname
  const editorLink = await inviteLink(page, 'Editor')
  const viewerLink = await inviteLink(page, 'Viewer')
  expect(editorLink).toMatch(/\/invite#.+/)

  const editorPage = await (await newContext()).newPage()
  await test.step('the editor joins and opens the design', async () => {
    await join(editorPage, editor, editorLink, 'Editor', team)
    await openApp(editorPage, `${projectPath}/design`)
    await editorPage.waitForURL(/\/designs\//)
    await expect(editorPage.getByRole('region', { name: 'Add' })).toBeVisible()
  })

  await test.step('the owner sees the lock and cannot edit meanwhile', async () => {
    // A held lock is refused with a 400 from the RPC; the browser logs it.
    guard.allow(/400 \(Bad Request\) \(.*\/rest\/v1\/rpc\/acquire_design_lock\)/)
    await openApp(page, new URL(editorPage.url()).pathname)
    const banner = page.getByTestId('lock-banner')
    await expect(banner).toHaveAttribute('data-status', 'other')
    await expect(banner).toContainText(`${editor.name} is editing this design.`)
    await expect(
      page.getByRole('region', { name: 'Add' }).getByRole('button', { name: 'Text' }),
    ).toBeDisabled()
  })

  await test.step('the editor leaves; editing opens for the owner', async () => {
    await editorPage.getByRole('button', { name: 'Done' }).click()
    await editorPage.waitForURL(/\/projects\/[^/]+$/)
    await expect(
      page.getByRole('region', { name: 'Add' }).getByRole('button', { name: 'Text' }),
    ).toBeEnabled({
      timeout: 45_000,
    })
  })

  const viewerPage = await (await newContext()).newPage()
  await test.step('a viewer cannot issue', async () => {
    await join(viewerPage, viewer, viewerLink, 'Viewer', team)
    await openApp(viewerPage, `${projectPath}/issue`)
    await expect(viewerPage.getByRole('button', { name: /^Issue \d+ certificates?$/ })).toHaveCount(
      0,
    )
    await expect(
      viewerPage.getByText(/viewers? can.t issue|only owners and admins/i).first(),
    ).toBeVisible()
  })

  await test.step('the owner cannot delete the account while the only owner of a shared team', async () => {
    await openApp(page, '/settings')
    const section = page.getByTestId('delete-account')
    await expect(section.getByTestId('blocking-teams')).toContainText(team)
    await expect(section.getByRole('button', { name: 'Delete account…' })).toBeDisabled()
  })
})
