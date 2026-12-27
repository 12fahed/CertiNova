// @vitest-environment happy-dom
/* eslint-disable vue/one-component-per-file -- small test harness components */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import LeaveConfirmDialog from '@/components/layout/LeaveConfirmDialog.vue'
import { createCapabilities } from '@/composables/useCapabilities.ts'
import { leaveGuardPlugin } from '@/composables/useLeaveGuard.ts'
import { contentsKey } from '@/database/contents.ts'
import { sessionKey } from '@/database/session.ts'
import { issueSelection } from '@/lib/issue/selection.ts'
import { attachLeaveGuard, createLeaveGuard } from '@/lib/leave-guard.ts'
import { toStored } from '@/lib/studio/design-store.ts'
import { openTestSession } from '@/test/database.ts'
import { design, NAME, text } from '@/test/docs.ts'
import RecipientListPage from './RecipientListPage.vue'

const COURSE = { key: 'course', label: 'Course' }
const ROWS = [
  { 'Full Name': 'Asha Rao', Course: 'Web', Email: 'asha@example.com' },
  { 'Full Name': 'Ravi Kumar', Course: '', Email: 'ravi@example.com' },
  { 'Full Name': 'Meera Iyer', Course: '', Email: 'meera@example.com' },
  { 'Full Name': 'asha  rao', Course: 'Web', Email: 'asha@example.com' },
]

let wrapper: VueWrapper | null = null
let close: (() => Promise<void>) | null = null
let detach: (() => void) | null = null

// The grid is virtualised: it renders the rows that fit its (mocked) size.
const size = (value: number) => ({ configurable: true, get: () => value })
const saved = {
  height: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight'),
  width: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth'),
}
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', size(600))
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', size(1000))
})
afterAll(() => {
  if (saved.height) Object.defineProperty(HTMLElement.prototype, 'clientHeight', saved.height)
  if (saved.width) Object.defineProperty(HTMLElement.prototype, 'clientWidth', saved.width)
})

afterEach(async () => {
  wrapper?.unmount()
  detach?.()
  await close?.()
  wrapper = null
  close = null
  detach = null
  document.body.innerHTML = ''
})

async function visit(rows = ROWS) {
  const test = await openTestSession()
  close = test.close
  const { data } = test.db
  const project = await data.projects.create({
    workspaceId: test.session.workspaceId.value!,
    name: 'Hackathon',
  })
  const doc = design(
    [text('name', { runs: [{ field: 'name' }] }), text('course', { runs: [{ field: 'course' }] })],
    [NAME, COURSE],
  )
  await data.designs.create({ projectId: project.id, name: 'Main', document: toStored(doc) })
  const list = await data.recipients.createList({
    projectId: project.id,
    name: 'Participants',
    columns: ['Full Name', 'Course', 'Email'],
    rows,
    fieldMap: { 'Full Name': 'name', Course: 'course', Email: null },
    source: { kind: 'csv', name: 'participants.csv' },
  })

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/projects/:projectId/recipients/:listId', component: RecipientListPage },
      { path: '/:any(.*)*', component: defineComponent({ render: () => h('p', 'Elsewhere') }) },
    ],
  })
  const guard = createLeaveGuard()
  detach = attachLeaveGuard(router, guard)
  await router.push(`/projects/${project.id}/recipients/${list.id}`)
  const target = document.createElement('div')
  target.id = 'focus-actions'
  document.body.append(target)
  const Harness = defineComponent({ render: () => [h(RouterView), h(LeaveConfirmDialog)] })
  wrapper = mount(Harness, {
    attachTo: document.body,
    global: {
      plugins: [router, leaveGuardPlugin(guard), createCapabilities({ platform: 'web' })],
      provide: {
        [sessionKey as symbol]: test.session,
        [contentsKey as symbol]: test.contents,
      },
    },
  })
  await vi.waitFor(() => expect(wrapper!.find('[data-testid=recipient-grid]').exists()).toBe(true))
  await flushPromises()
  return { router, data, list, project }
}

const grid = () => wrapper!.get('[data-testid=recipient-grid]')
const rowTexts = () =>
  grid()
    .findAll('[role=row]')
    .slice(1)
    .map((row) => row.findAll('[role=gridcell]')[2]?.text() ?? '')
const tab = (name: RegExp) => wrapper!.findAll('button').find((b) => name.test(b.text()))!
const cell = (row: number, col: number) =>
  grid().findAll('[role=row]')[row + 1]!.findAll('[role=gridcell]')[col + 2]!

describe('RecipientListPage', () => {
  it('shows the rows, the matches and the checks', async () => {
    await visit()
    expect(rowTexts()).toEqual(['Asha Rao', 'Ravi Kumar', 'Meera Iyer', 'asha  rao'])
    expect(grid().text()).toContain('{name}')
    expect(tab(/^All/).text()).toBe('All 4')
    expect(tab(/^Problems/).text()).toBe('Problems 3')
    expect(wrapper!.text()).toContain('rows have no course. They block issuing.')
    expect(wrapper!.text()).toContain('possible duplicate. You can still issue.')
    expect(cell(1, 1).text()).toBe('Click to add')
    expect(cell(1, 1).attributes('aria-invalid')).toBe('true')
    expect(grid().text()).toContain('Duplicate of row 1')
  })

  it('edits a missing value inline and the problem count drops', async () => {
    const { data, list } = await visit()
    await cell(1, 1).trigger('click')
    await flushPromises()
    const input = cell(1, 1).get('input')
    await input.setValue('Data')
    await input.trigger('keydown', { key: 'Enter' })
    await vi.waitFor(async () => {
      const rows = await data.recipients.rows(list.id)
      expect(rows[1]?.values['Course']).toBe('Data')
    })
    await vi.waitFor(() => expect(tab(/^Problems/).text()).toBe('Problems 2'))
    expect(cell(1, 1).text()).toBe('Data')
  })

  it('moves with the keyboard, cancels with Escape and saves with Tab', async () => {
    const { data, list } = await visit()
    await cell(0, 0).trigger('click')
    await flushPromises()
    await cell(0, 0).get('input').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(cell(0, 0).find('input').exists()).toBe(false)
    expect(document.activeElement?.textContent?.trim()).toBe('Asha Rao')

    await cell(0, 0).trigger('keydown', { key: 'ArrowDown' })
    await flushPromises()
    expect(document.activeElement?.textContent?.trim()).toBe('Ravi Kumar')
    await cell(1, 0).trigger('keydown', { key: 'F2' })
    await flushPromises()
    const input = cell(1, 0).get('input')
    await input.setValue('Ravi K.')
    await input.trigger('keydown', { key: 'Tab' })
    await flushPromises()
    expect(cell(1, 1).find('input').exists()).toBe(false)
    expect(document.activeElement?.id).toBe(cell(1, 1).attributes('id'))
    await vi.waitFor(async () => {
      expect((await data.recipients.rows(list.id))[1]?.values['Full Name']).toBe('Ravi K.')
    })

    // Typing on a cell starts editing with that letter.
    await cell(1, 1).trigger('keydown', { key: 'W' })
    await flushPromises()
    expect((cell(1, 1).get('input').element as HTMLInputElement).value).toBe('W')
  })

  it('filters problems, blocked rows first, and searches', async () => {
    await visit()
    await tab(/^Problems/).trigger('click')
    await flushPromises()
    expect(rowTexts()).toEqual(['Ravi Kumar', 'Meera Iyer', 'asha  rao'])
    await tab(/^All/).trigger('click')
    await wrapper!.get('input[type=search]').setValue('meera')
    await vi.waitFor(() => expect(rowTexts()).toEqual(['Meera Iyer']))
  })

  it('adds and deletes rows', async () => {
    const { data, list } = await visit()
    await tab(/Add row/).trigger('click')
    await vi.waitFor(() => expect(rowTexts()).toHaveLength(5))
    await vi.waitFor(() => expect(cell(4, 0).find('input').exists()).toBe(true))
    expect((await data.recipients.rows(list.id)).length).toBe(5)

    await grid().findAll('[role=row]')[2]!.get('input[type=checkbox]').trigger('click')
    await tab(/Delete 1 row/).trigger('click')
    await flushPromises()
    const confirm = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Delete')
    confirm!.click()
    await vi.waitFor(async () => expect((await data.recipients.rows(list.id)).length).toBe(4))
    expect(rowTexts()).not.toContain('Ravi Kumar')
  })

  it('sends picked rows to the Issue screen', async () => {
    const { router, data, list, project } = await visit()
    await grid().findAll('[role=row]')[1]!.get('input[type=checkbox]').trigger('click')
    await grid().findAll('[role=row]')[3]!.get('input[type=checkbox]').trigger('click')
    await tab(/Issue 2 rows/).trigger('click')
    // The list still has problems, so leaving asks first.
    await vi.waitFor(() => expect(document.querySelector('[role=alertdialog]')).not.toBeNull())
    ;[...document.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Leave')!
      .click()
    await vi.waitFor(() =>
      expect(router.currentRoute.value.fullPath).toBe(
        `/projects/${project.id}/issue?list=${list.id}&rows=selected`,
      ),
    )
    const rows = await data.recipients.rows(list.id)
    expect([...(issueSelection(list.id) ?? [])].sort()).toEqual([rows[0]!.id, rows[2]!.id].sort())
  })

  it('saves a changed column match and checks again', async () => {
    const { data, list } = await visit()
    const selects = wrapper!.findAll('select').filter((s) => s.text().includes('Not on design'))
    expect(selects).toHaveLength(3)
    // Email → course: the Course column lets go of it, and every row has an email.
    await selects[2]!.setValue('course')
    await vi.waitFor(() => expect(tab(/^Problems/).text()).toBe('Problems 1'))
    await vi.waitFor(async () =>
      expect((await data.recipients.getList(list.id))?.fieldMap).toEqual({
        'Full Name': 'name',
        Course: null,
        Email: 'course',
      }),
    )
  })

  it('asks before leaving while rows block issuing', async () => {
    const { router } = await visit()
    void router.push('/projects/x')
    await vi.waitFor(() => expect(document.body.textContent).toContain('Leave this list?'))
    expect(document.body.textContent).toContain(
      'Your edits are saved. 2 rows still have no course, so they cannot be issued until you fix them.',
    )
    const stay = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'Keep fixing',
    )
    stay!.click()
    await flushPromises()
    expect(router.currentRoute.value.path).toContain('/recipients/')
  })

  it('leaves without asking when every row can be issued', async () => {
    const { router } = await visit(ROWS.slice(0, 1))
    await router.push('/projects/x')
    expect(router.currentRoute.value.path).toBe('/projects/x')
  })
})
