// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref, type Component } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { TeamRole } from '@certinova/storage'
import type { TeamMember } from '@certinova/storage/supabase'
import ItemMenu from '@/components/common/ItemMenu.vue'
import IssuedBatches from '@/components/issue/IssuedBatches.vue'
import WorkspaceSwitcher from '@/components/layout/WorkspaceSwitcher.vue'
import DesignLockBanner from '@/components/studio/DesignLockBanner.vue'
import { TooltipProvider } from '@/components/ui/tooltip/index.ts'
import type { StudioLock } from '@/composables/studio/useDesignLock.ts'
import { provideTeamWorkspace, type TeamWorkspace } from '@/composables/teams/useTeamWorkspace.ts'
import { workspaceAccess } from '@/lib/teams/access.ts'
import type { LockStatus } from '@/lib/teams/design-lock.ts'
import InvitesSection from './InvitesSection.vue'
import MembersSection from './MembersSection.vue'
import OfflineBanner from './OfflineBanner.vue'
import UsageMeters from './UsageMeters.vue'

let wrapper: VueWrapper | null = null
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
})

/** A team workspace with just enough to drive access and the offline state. */
function fakeTeam(role: TeamRole, offline = false): TeamWorkspace {
  const isOffline = ref(offline)
  return {
    team: computed(() => ({
      id: 't',
      name: 'Riverside',
      kind: 'team',
      role,
      createdAt: 0,
      updatedAt: 0,
    })),
    access: computed(() => workspaceAccess({ kind: 'team', role, offline: isOffline.value })),
    offline: computed(() => isOffline.value),
    connection: ref(offline ? 'offline' : 'online'),
  } as unknown as TeamWorkspace
}

function render(component: Component, props: Record<string, unknown> = {}, team?: TeamWorkspace) {
  const Harness = defineComponent({
    setup() {
      if (team) provideTeamWorkspace(team)
      return () => h(TooltipProvider, null, { default: () => h(component, props) })
    },
  })
  wrapper = mount(Harness, { attachTo: document.body })
  return wrapper
}

async function openMenu(trigger: Element): Promise<HTMLElement[]> {
  trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
  ;(trigger as HTMLElement).click()
  await flushPromises()
  return [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
}

const member = (userId: string, name: string, role: TeamRole): TeamMember => ({
  teamId: 't',
  userId,
  role,
  name,
  email: `${userId}@example.com`,
  avatarUrl: null,
  joinedAt: 0,
})

describe('WorkspaceSwitcher', () => {
  const props = {
    current: { id: 'p', name: 'My workspace', kind: 'personal', detail: 'On this device' },
    workspaces: [
      { id: 'p', name: 'My workspace', kind: 'personal', detail: 'On this device' },
      { id: 't1', name: 'Riverside', kind: 'team', detail: 'Team · Owner', role: 'owner' },
      { id: 't2', name: 'Hill School', kind: 'team', detail: 'Team · Viewer', role: 'viewer' },
    ],
    teamsAvailable: true,
    canCreateTeam: true,
  }

  it('lists teams apart from personal workspaces, each with its role', async () => {
    const w = render(WorkspaceSwitcher, props)
    const items = await openMenu(w.get('[data-testid="workspace-switcher"]').element)
    const teams = items.filter((item) => item.dataset['testid'] === 'team-option')
    expect(teams.map((t) => t.textContent?.replace(/\s+/g, '').trim())).toEqual([
      'RiversideOwner',
      'HillSchoolViewer',
    ])
    teams[1]!.click()
    await flushPromises()
    expect(w.findComponent(WorkspaceSwitcher).emitted('select')).toEqual([['t2']])
  })

  it('asks to sign in before a team can be created', async () => {
    const w = render(WorkspaceSwitcher, { ...props, canCreateTeam: false })
    const items = await openMenu(w.get('[data-testid="workspace-switcher"]').element)
    const create = items.find((i) => /New team workspace/.test(i.textContent ?? ''))!
    expect(create.getAttribute('data-disabled')).not.toBeNull()
    expect(create.textContent).toContain('Sign in to work with a team')
  })
})

describe('role gating', () => {
  it('hides rename and delete for viewers and while offline', () => {
    expect(render(ItemMenu, { label: 'Actions' }).find('[aria-label="Actions"]').exists()).toBe(
      true,
    )
    wrapper!.unmount()
    expect(
      render(ItemMenu, { label: 'Actions' }, fakeTeam('viewer'))
        .find('[aria-label="Actions"]')
        .exists(),
    ).toBe(false)
    wrapper!.unmount()
    expect(
      render(ItemMenu, { label: 'Actions' }, fakeTeam('owner', true))
        .find('[aria-label="Actions"]')
        .exists(),
    ).toBe(false)
  })

  it('hides deleting batches from members who cannot issue', () => {
    const batch = {
      batch: {
        id: 'b',
        kind: 'plain',
        status: 'issued',
        rowCount: 2,
        createdAt: 0,
        purgedAt: null,
      },
      listName: 'Students',
      designName: 'Main',
      designVersion: 1,
    }
    const w = render(IssuedBatches, {
      batches: [batch],
      busy: false,
      activeId: null,
      canDelete: false,
    })
    expect(w.find('[aria-label^="Delete batch"]').exists()).toBe(false)
  })
})

describe('OfflineBanner', () => {
  it('shows only while a team is open and offline', () => {
    expect(render(OfflineBanner, {}, fakeTeam('editor')).text()).toBe('')
    wrapper!.unmount()
    const w = render(OfflineBanner, {}, fakeTeam('editor', true))
    expect(w.get('[data-testid="offline-banner"]').text()).toMatch(/You’re offline/)
    expect(w.find('[role="status"]').exists()).toBe(true)
  })
})

describe('MembersSection', () => {
  const members = [
    member('me', 'Alice Rao', 'admin'),
    member('o', 'Olu Owner', 'owner'),
    member('e', 'Eva Editor', 'editor'),
  ]
  const actions = () => ({
    setRole: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    transfer: vi.fn(async () => undefined),
    leave: vi.fn(async () => undefined),
  })

  it('lets an admin change editors and viewers, but not owners', async () => {
    const a = actions()
    const w = render(MembersSection, {
      members,
      myRole: 'admin',
      myId: 'me',
      teamName: 'Riverside',
      disabled: false,
      ...a,
    })
    const rows = w.findAll('[data-testid="member-row"]')
    expect(rows[0]!.text()).toContain('(you)')
    expect(rows[1]!.find('select').exists()).toBe(false)
    const select = rows[2]!.get('select')
    expect(select.findAll('option').map((o) => o.text())).toEqual(['Editor', 'Viewer'])
    await select.setValue('viewer')
    expect(a.setRole).toHaveBeenCalledWith('e', 'viewer')
  })

  it('shows the last-owner rule when the only owner tries to leave', async () => {
    const a = actions()
    a.leave.mockRejectedValue(
      Object.assign(new Error('x'), { code: 'conflict', reason: 'last_owner' }),
    )
    const w = render(MembersSection, {
      members: [member('me', 'Alice Rao', 'owner')],
      myRole: 'owner',
      myId: 'me',
      teamName: 'Riverside',
      disabled: false,
      ...a,
    })
    await w
      .findAll('button')
      .find((b) => /Leave team/.test(b.text()))!
      .trigger('click')
    await flushPromises()
    const confirm = [...document.body.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Leave team' && b.getAttribute('type') === 'submit',
    )!
    confirm.click()
    await flushPromises()
    expect(document.body.querySelector('[role="alert"]')?.textContent).toMatch(
      /A team always needs an owner/,
    )
  })

  it('lets an owner hand the team over', async () => {
    const a = actions()
    const w = render(MembersSection, {
      members: [member('me', 'Alice Rao', 'owner'), member('e', 'Eva Editor', 'editor')],
      myRole: 'owner',
      myId: 'me',
      teamName: 'Riverside',
      disabled: false,
      ...a,
    })
    const items = await openMenu(w.get('[aria-label="Actions for Eva Editor"]').element)
    items.find((i) => /Make owner/.test(i.textContent ?? ''))!.click()
    await flushPromises()
    ;[...document.body.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Hand over')!
      .click()
    await flushPromises()
    expect(a.transfer).toHaveBeenCalledWith('e')
  })
})

describe('InvitesSection', () => {
  it('creates a link, shows it once, then lists pending invites to revoke', async () => {
    const create = vi.fn(async () => 'tok-abcdefghijklmnopqrstu')
    const revoke = vi.fn(async () => true)
    const w = render(InvitesSection, {
      roles: ['editor', 'viewer'],
      invites: [
        { id: 'i1', teamId: 't', role: 'viewer', createdBy: 'me', createdAt: 0, expiresAt: 0 },
      ],
      disabled: false,
      create,
      revoke,
    })
    await w.get('select').setValue('viewer')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(create).toHaveBeenCalledWith('viewer')
    const link = w.get('input[readonly]')
    expect((link.element as HTMLInputElement).value).toBe(
      `${window.location.origin}/invite#tok-abcdefghijklmnopqrstu`,
    )
    expect(w.text()).toContain('shown only once')
    await w
      .findAll('button')
      .find((b) => b.text() === 'Done')!
      .trigger('click')
    expect(w.find('input[readonly]').exists()).toBe(false)

    await w.get('[data-testid="pending-invite"] button').trigger('click')
    expect(revoke).toHaveBeenCalledWith('i1')
  })

  it('maps the member limit to a clear message', async () => {
    const create = vi.fn(async () => {
      throw Object.assign(new Error('x'), { code: 'limit', reason: 'member_limit' })
    })
    const w = render(InvitesSection, {
      roles: ['editor'],
      invites: [],
      disabled: false,
      create,
      revoke: vi.fn(),
    })
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(w.get('[role="alert"]').text()).toMatch(/The team is full: 10 members/)
  })
})

describe('UsageMeters', () => {
  it('shows seats with pending invites, storage in MB and rows', () => {
    const w = render(UsageMeters, {
      usage: {
        teamId: 't',
        members: 4,
        pendingInvites: 2,
        storageBytes: 48 * 1_048_576,
        recipientRows: 1200,
      },
      limits: { members: 10, storageBytes: 209_715_200, recipientRows: 50_000, ownedTeams: 3 },
    })
    const meters = w.findAll('[role="meter"]').map((m) => m.attributes('aria-valuetext'))
    expect(meters).toEqual(['6 of 10', '48 of 200 MB', '1,200 of 50,000'])
    expect(w.text()).toContain('2 pending invites hold seats')
  })
})

describe('DesignLockBanner', () => {
  function lock(status: LockStatus, options: { canTakeOver?: boolean } = {}): StudioLock {
    return {
      status: ref(status),
      holder: ref('bob'),
      holderName: computed(() => 'Bob Iyer'),
      busy: ref(false),
      problem: ref(null),
      canEdit: computed(() => status === 'held'),
      canTakeOver: computed(() => options.canTakeOver ?? false),
      start: vi.fn(),
      retry: vi.fn(),
      takeOver: vi.fn(),
      lose: vi.fn(),
      regain: vi.fn(),
      stop: vi.fn(),
      bind: vi.fn(),
    } as unknown as StudioLock
  }
  const saveCopy = vi.fn(async () => 'Main (my edits)')

  it('says nothing while this person holds the lock', () => {
    expect(render(DesignLockBanner, { lock: lock('held'), saveCopy }).text()).toBe('')
  })

  it('names the teammate who is editing, with Take over for owners and admins', async () => {
    const plain = render(DesignLockBanner, { lock: lock('other'), saveCopy })
    expect(plain.text()).toContain('Bob Iyer is editing this design.')
    expect(plain.text()).not.toContain('Take over')
    plain.unmount()
    const l = lock('other', { canTakeOver: true })
    const w = render(DesignLockBanner, { lock: l, saveCopy })
    await w
      .findAll('button')
      .find((b) => b.text() === 'Take over')!
      .trigger('click')
    expect(l.takeOver).toHaveBeenCalled()
  })

  it('keeps a lost edit as a copy, or loads the latest', async () => {
    const l = lock('lost')
    const w = render(DesignLockBanner, { lock: l, saveCopy })
    expect(w.get('[role="alert"]').text()).toContain('Bob Iyer took over this design.')
    await w
      .findAll('button')
      .find((b) => /Keep my edits as a copy/.test(b.text()))!
      .trigger('click')
    await flushPromises()
    expect(saveCopy).toHaveBeenCalled()
    expect(w.text()).toContain('Your edits are saved as “Main (my edits)”')
    await w
      .findAll('button')
      .find((b) => /Load the latest/.test(b.text()))!
      .trigger('click')
    expect(l.regain).toHaveBeenCalled()
  })

  it('explains read-only views for viewers', () => {
    expect(render(DesignLockBanner, { lock: lock('viewer'), saveCopy }).text()).toMatch(
      /viewer in this team/,
    )
  })
})
