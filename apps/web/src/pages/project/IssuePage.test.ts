// @vitest-environment happy-dom
/* eslint-disable vue/one-component-per-file -- small test harness components */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, shallowRef } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { createSeedSigner } from '@certinova/record'
import type { TeamRole } from '@certinova/storage'
import { unzipSync } from 'fflate'
import LeaveConfirmDialog from '@/components/layout/LeaveConfirmDialog.vue'
import { issueEnvPlugin, type IssueEnv } from '@/composables/issue/useIssueEnv.ts'
import { issuerKeyPlugin, type IssuerKey } from '@/composables/issue/useIssuerKey.ts'
import { teamWorkspaceKey } from '@/composables/teams/useTeamWorkspace.ts'
import { createCapabilities } from '@/composables/useCapabilities.ts'
import { leaveGuardPlugin } from '@/composables/useLeaveGuard.ts'
import { contentsKey } from '@/database/contents.ts'
import { sessionKey } from '@/database/session.ts'
import {
  createMemorySink,
  type GenerateController,
  type GenerateResult,
} from '@/lib/generate/index.ts'
import { testDesign } from '@/lib/generate/testing.ts'
import { setIssueSelection } from '@/lib/issue/selection.ts'
import { workspaceAccess } from '@/lib/teams/access.ts'
import { attachLeaveGuard, createLeaveGuard } from '@/lib/leave-guard.ts'
import { toStored } from '@/lib/studio/design-store.ts'
import { domTestPool } from '@/test/generate-pool.ts'
import { openTestSession } from '@/test/database.ts'
import IssuePage from './IssuePage.vue'

const ROWS = [
  { Name: 'Asha Rao', Course: 'Web', Email: 'asha@example.com' },
  { Name: 'Ravi Kumar', Course: '', Email: 'ravi@example.com' },
  { Name: 'Meera Iyer', Course: 'Data', Email: '=cmd' },
  { Name: 'Arjun Mehta', Course: 'Data', Email: '' },
]

let wrapper: VueWrapper | null = null
let close: (() => Promise<void>) | null = null
let detach: (() => void) | null = null

afterEach(async () => {
  wrapper?.unmount()
  detach?.()
  await close?.()
  wrapper = null
  close = null
  detach = null
  document.body.innerHTML = ''
})

interface VisitOptions {
  env?: Partial<IssueEnv>
  signedIn?: boolean
  key?: IssuerKey | null
  query?: (ids: { list: string }) => string
  before?: (setup: Setup) => Promise<void> | void
  /** Wait for the readiness line; off when the list is gone. */
  ready?: boolean
  /** Open as a member of a team with this role. */
  teamRole?: TeamRole
}

interface Setup {
  data: Awaited<ReturnType<typeof openTestSession>>['db']['data']
  local: Awaited<ReturnType<typeof openTestSession>>['db']['local']
  workspace: string
  project: string
  list: string
  rows: string[]
}

async function visit(options: VisitOptions = {}) {
  const test = await openTestSession()
  close = test.close
  const { data } = test.db
  const project = await data.projects.create({
    workspaceId: test.session.workspaceId.value!,
    name: 'Hackathon',
  })
  await data.designs.create({
    projectId: project.id,
    name: 'Main',
    document: toStored(testDesign()),
  })
  const list = await data.recipients.createList({
    projectId: project.id,
    name: 'Participants',
    columns: ['Name', 'Course', 'Email'],
    rows: ROWS,
    fieldMap: { Name: 'name', Course: 'course', Email: null },
  })
  const rowIds = (await data.recipients.rows(list.id)).map((row) => row.id)
  await options.before?.({
    data,
    local: test.db.local,
    workspace: project.workspaceId,
    project: project.id,
    list: list.id,
    rows: rowIds,
  })

  const downloads: { blob: Blob; name: string }[] = []
  const env: Partial<IssueEnv> = {
    pool: domTestPool(2),
    chooseSink: async (target) => createMemorySink(target),
    sinkKind: () => 'memory',
    download: (blob, name) => downloads.push({ blob, name }),
    ...options.env,
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/projects/:projectId/issue', component: IssuePage },
      { path: '/:any(.*)*', component: defineComponent({ render: () => h('p', 'Elsewhere') }) },
    ],
  })
  const guard = createLeaveGuard()
  detach = attachLeaveGuard(router, guard)
  await router.push(`/projects/${project.id}/issue${options.query?.({ list: list.id }) ?? ''}`)
  const Harness = defineComponent({ render: () => [h(RouterView), h(LeaveConfirmDialog)] })
  const capabilities = createCapabilities({
    platform: 'web',
    auth: options.signedIn ? 'signed-in' : 'signed-out',
  })
  wrapper = mount(Harness, {
    attachTo: document.body,
    global: {
      plugins: [
        router,
        leaveGuardPlugin(guard),
        capabilities,
        issueEnvPlugin(env),
        issuerKeyPlugin(shallowRef(options.key ?? null)),
      ],
      provide: {
        [sessionKey as symbol]: test.session,
        [contentsKey as symbol]: test.contents,
        ...(options.teamRole && {
          [teamWorkspaceKey as symbol]: {
            access: computed(() =>
              workspaceAccess({ kind: 'team', role: options.teamRole!, offline: false }),
            ),
          },
        }),
      },
    },
  })
  const shown = options.ready === false ? '[data-testid=issued-batches]' : '[data-testid=readiness]'
  await vi.waitFor(() => expect(wrapper!.find(shown).exists()).toBe(true))
  await flushPromises()
  return { router, data, project, list, downloads }
}

const text = () => wrapper!.text()
const button = (label: string | RegExp) => {
  const found = [...document.body.querySelectorAll('button')].find((b) =>
    typeof label === 'string' ? b.textContent?.trim() === label : label.test(b.textContent ?? ''),
  )
  if (!found) throw new Error(`No button ${label}`)
  return found
}
const click = async (label: string | RegExp) => {
  button(label).click()
  await flushPromises()
}
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())
const finished = () =>
  vi.waitFor(() => expect(wrapper!.find('[data-testid=run-result]').exists()).toBe(true), {
    timeout: 15_000,
  })

describe('IssuePage', () => {
  it('shows readiness and issues only the ready rows', async () => {
    const { data, project, downloads } = await visit()
    expect(wrapper!.get('[data-testid=readiness]').text()).toBe(
      '1 row has no course. Issue the 3 ready rows now and the rest later, or fix them first.',
    )
    expect(wrapper!.get('[data-testid=readiness] a').attributes('href')).toMatch(/\/recipients\//)
    await click('Issue 3 certificates')
    await finished()
    expect(text()).toContain('3 certificates issued')
    expect(downloads).toHaveLength(1)
    expect(Object.keys(unzipSync(await bytesOf(downloads[0]!.blob)))).toEqual([
      'Asha Rao - Hackathon.pdf',
      'Meera Iyer - Hackathon.pdf',
      'Arjun Mehta - Hackathon.pdf',
    ])
    const [batch] = await data.batches.list(project.id)
    expect(batch).toMatchObject({ kind: 'plain', status: 'issued', rowCount: 3 })
    await vi.waitFor(() =>
      expect(wrapper!.get('[data-testid=issued-batches]').text()).toContain('Issued'),
    )
  }, 30_000)

  it('updates the file name example and flags unknown tokens', async () => {
    await visit()
    expect(text()).toContain('Example: Asha Rao - Hackathon.pdf')
    const input = wrapper!.get('input[aria-describedby]')
    await input.setValue('{row} {course} {grade}')
    expect(text()).toContain('Example: 1 Web {grade}.pdf')
    expect(text()).toContain('{grade} is not a field, so it stays as typed.')
    await click('PNG images')
    expect(text()).toContain('Example: 1 Web {grade}.png')
  })

  it('issues the rows picked on the recipients screen', async () => {
    await visit({
      before: ({ list, rows }) => setIssueSelection(list, [rows[1]!, rows[2]!]),
      query: ({ list }) => `?list=${list}&rows=selected`,
    })
    expect(text()).toContain('Issuing the 2 rows you picked.')
    expect(wrapper!.get('[data-testid=readiness]').text()).toBe(
      '1 row has no course. Issue the 1 ready row now and the rest later, or fix them first.',
    )
    expect(button(/^Issue 1 certificate$/)).toBeTruthy()
    await click('Issue the whole list')
    expect(text()).toContain('Issue 3 certificates')
  })

  it('keeps verifiable issue hidden until signed in with a key', async () => {
    await visit({ signedIn: true })
    expect(text()).toContain('These are plain certificates without a verify link.')
    expect(text()).not.toContain('Signed by')
    wrapper!.unmount()
    wrapper = null
    await close?.()
    detach?.()

    const signer = createSeedSigner(new Uint8Array(32).fill(5))
    const key: IssuerKey = {
      provider: { signer: async () => signer },
      keyId: null,
      signedBy: { name: 'Meera Kapoor', organisation: 'Riverside Institute' },
    }
    await visit({ key })
    expect(text()).not.toContain('Signed by')
    wrapper!.unmount()
    wrapper = null
    await close?.()
    detach?.()

    // A personal project stays plain and points to a team.
    await visit({ signedIn: true, key })
    expect(text()).not.toContain('Signed by')
    expect(text()).toContain('Verifiable certificates are issued by a team.')
    expect(button('Copy to team')).toBeTruthy()
    wrapper!.unmount()
    wrapper = null
    await close?.()
    detach?.()

    // Team editors never see the option.
    await visit({ signedIn: true, key, teamRole: 'editor' })
    expect(text()).not.toContain('Signed by')
    expect(text()).toContain('Only owners and admins issue verifiable certificates in a team.')
    wrapper!.unmount()
    wrapper = null
    await close?.()
    detach?.()

    const { data, project } = await visit({ signedIn: true, key, teamRole: 'owner' })
    expect(text()).toContain('Signed by Meera Kapoor for Riverside Institute')
    expect(text()).toContain('Show the certificate image on the verify page')
    expect(text()).toContain('It gives the same signatures.')
    // The image needs the directory; this page has none, so it offers to go without.
    await click('Issue 3 certificates')
    expect(wrapper!.get('[role=alert]').text()).toBe(
      'The verify page image needs the CertiNova directory.',
    )
    await click('Issue without the image')
    await finished()
    const [batch] = await data.batches.list(project.id)
    expect(batch).toMatchObject({ kind: 'verifiable', status: 'issued' })
  }, 30_000)

  it('lets team editors test but not issue, and says who can', async () => {
    await visit({ teamRole: 'editor' })
    expect(button('Issue 3 certificates').disabled).toBe(true)
    expect(button('Test export').disabled).toBe(false)
    expect(wrapper!.get('[data-testid=issue-blocked]').text()).toBe(
      'Only owners and admins issue certificates in a team. You can still run a test export.',
    )
  })

  it('lets team admins issue', async () => {
    await visit({ teamRole: 'admin' })
    expect(button('Issue 3 certificates').disabled).toBe(false)
    expect(wrapper!.find('[data-testid=issue-blocked]').exists()).toBe(false)
  })

  it('makes a test export that is not saved as a batch', async () => {
    const { data, project, downloads } = await visit()
    await click('Test export')
    await finished()
    expect(text()).toContain('Test export ready')
    expect(downloads.map((d) => d.name)).toEqual(['Test export - Hackathon.zip'])
    expect(await data.batches.list(project.id)).toEqual([])
  }, 30_000)

  it('runs the test export the project header asked for, once', async () => {
    const { data, project, downloads, router } = await visit({ query: () => '?test=1' })
    await finished()
    expect(text()).toContain('Test export ready')
    expect(downloads.map((d) => d.name)).toEqual(['Test export - Hackathon.zip'])
    expect(router.currentRoute.value.query).toEqual({})
    expect(await data.batches.list(project.id)).toEqual([])
  }, 30_000)

  it('pauses, resumes and cancels; leaving while running cancels the batch', async () => {
    let finish: (result: GenerateResult) => void = () => undefined
    const pause = vi.fn()
    const resume = vi.fn()
    const start = vi.fn((): GenerateController => ({
      state: 'running',
      progress: () => ({
        state: 'running',
        done: 1,
        failed: 0,
        total: 3,
        ratePerSecond: 40,
        secondsLeft: 3,
        threads: 4,
      }),
      pause,
      resume,
      cancel: () =>
        finish({
          status: 'cancelled',
          rows: [],
          failures: [],
          issued: 0,
          output: null,
          elapsedMs: 1,
          threads: 4,
          fellBack: false,
        }),
      result: new Promise((resolve) => (finish = resolve)),
    }))
    const { router, data, project } = await visit({ env: { start } })
    await click('Issue 3 certificates')
    await vi.waitFor(() => expect(wrapper!.find('[data-testid=run-progress]').exists()).toBe(true))
    expect(text()).toContain('0 / 3')
    await click('Pause')
    expect(pause).toHaveBeenCalledOnce()
    expect(wrapper!.get('[data-testid=run-progress] [role=status]').text()).toContain('Paused')
    await click('Resume')
    expect(resume).toHaveBeenCalledOnce()

    const navigation = router.push('/projects')
    await vi.waitFor(() =>
      expect(document.body.querySelector('[role=alertdialog]')?.textContent).toContain(
        'Stop issuing and leave?',
      ),
    )
    expect(document.body.querySelector('[role=alertdialog]')?.textContent).toContain(
      'Leaving cancels this batch.',
    )
    await click('Cancel batch and leave')
    await navigation
    expect(router.currentRoute.value.path).toBe('/projects')
    await vi.waitFor(async () =>
      expect((await data.batches.list(project.id))[0]!.status).toBe('cancelled'),
    )
  })

  it('downloads a batch again, exports its CSV, and deletes it', async () => {
    const { data, project, downloads } = await visit()
    await click('Issue 3 certificates')
    await finished()
    await click('Done')
    await vi.waitFor(() => expect(button('Download again')).toBeTruthy())
    // Focus moves from the outcome to the batches it was added to.
    expect(document.activeElement?.id).toBe('batches-heading')

    await click('Download again')
    await vi.waitFor(() => expect(document.body.querySelector('[role=dialog]')).not.toBeNull())
    const dialog = document.body.querySelector('[role=dialog]')!
    const inDialog = (label: string) =>
      [...dialog.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!
    inDialog('One combined PDF').click()
    await flushPromises()
    expect(inDialog('One combined PDF').getAttribute('aria-pressed')).toBe('true')
    inDialog('Download').click()
    await finished()
    expect(text()).toContain('Batch drawn again')
    expect(downloads.at(-1)!.name).toBe('Hackathon.pdf')

    const csv = document.body.querySelector<HTMLButtonElement>('[aria-label^="Recipients CSV"]')!
    csv.click()
    await vi.waitFor(() => expect(downloads.at(-1)!.name).toBe('Hackathon - recipients.csv'))
    const content = new TextDecoder().decode(await bytesOf(downloads.at(-1)!.blob))
    expect(content).toContain("Meera Iyer,'=cmd,Meera Iyer - Hackathon.pdf")

    document.body.querySelector<HTMLButtonElement>('[aria-label^="Delete batch"]')!.click()
    await vi.waitFor(() =>
      expect(document.body.querySelector('[role=alertdialog]')?.textContent).toContain(
        'Delete this batch?',
      ),
    )
    await click('Delete batch')
    await vi.waitFor(async () => expect(await data.batches.list(project.id)).toEqual([]))
  }, 30_000)

  it('explains why a purged batch cannot be downloaded again', async () => {
    await visit({
      ready: false,
      async before({ data, local, workspace, project }) {
        await data.batches.create({
          projectId: project,
          kind: 'plain',
          status: 'issued',
          rows: [{ values: { name: 'Asha Rao', course: 'Web' } }],
        })
        await local.retention.setDays(workspace, 1)
        await local.retention.purge(Date.now() + 3 * 86_400_000)
      },
    })
    const again = button('Download again')
    expect(again.disabled).toBe(true)
    const note = document.getElementById(again.getAttribute('aria-describedby')!)
    expect(note?.textContent).toContain('The rows were removed on')
    expect(document.body.querySelector('[aria-label^="Recipients CSV"]')).toBeNull()
  })
})
