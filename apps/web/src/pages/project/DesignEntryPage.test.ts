// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { sessionKey } from '@/database/session.ts'
import { toStored } from '@/lib/studio/design-store.ts'
import { blankDocument } from '@/lib/design/factories.ts'
import { paperSize } from '@/lib/design/paper.ts'
import { openTestSession } from '@/test/database.ts'
import DesignEntryPage from './DesignEntryPage.vue'

let wrapper: VueWrapper | null = null
let close: (() => Promise<void>) | null = null

afterEach(async () => {
  wrapper?.unmount()
  await close?.()
  wrapper = null
  close = null
})

async function visit(designs: number) {
  const test = await openTestSession()
  close = test.close
  const { data } = test.db
  const project = await data.projects.create({
    workspaceId: test.session.workspaceId.value!,
    name: 'P',
  })
  const created = []
  for (let i = 0; i < designs; i++) {
    created.push(
      await data.designs.create({
        projectId: project.id,
        name: `D${i}`,
        document: toStored(blankDocument(paperSize('a4', 'landscape'))),
      }),
    )
  }
  if (created.length > 1) {
    // The first design becomes the most recently edited one.
    await new Promise((resolve) => setTimeout(resolve, 5))
    created[0] = await data.designs.update(created[0]!.id, { name: 'Edited' })
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/projects/:projectId/design', component: DesignEntryPage },
      { path: '/:any(.*)*', component: { render: () => null } },
    ],
  })
  await router.push(`/projects/${project.id}/design`)
  wrapper = mount(RouterView, {
    global: { plugins: [router], provide: { [sessionKey as symbol]: test.session } },
  })
  return { router, project, created }
}

describe('DesignEntryPage', () => {
  it('forwards to the most recent design', async () => {
    const { router, project, created } = await visit(2)
    await vi.waitFor(() =>
      expect(router.currentRoute.value.path).toBe(
        `/projects/${project.id}/designs/${created[0]!.id}`,
      ),
    )
  })

  it('opens the new-design dialog on the project page when there is no design', async () => {
    const { router, project } = await visit(0)
    await vi.waitFor(() =>
      expect(router.currentRoute.value.fullPath).toBe(`/projects/${project.id}?new=design`),
    )
  })
})
