// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { deriveSteps } from '@/lib/project-steps.ts'
import StepStrip from './StepStrip.vue'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
})

function render(verifiable: boolean, activeId: 'design' | null = null) {
  const steps = deriveSteps(
    { designsReady: 2, recipientLists: 1, recipientProblems: 1, batchesIssued: 0 },
    { verifiableCertificates: verifiable },
  )
  return mount(StepStrip, {
    props: { steps, projectId: 'p1', activeId },
    global: { plugins: [router] },
  })
}

describe('StepStrip', () => {
  it('links each step and exposes its state', () => {
    const links = render(false).findAll('a')
    expect(links.map((a) => a.attributes('href'))).toEqual([
      '/projects/p1/design',
      '/projects/p1/recipients',
      '/projects/p1/issue',
      '/projects/p1/share',
    ])
    expect(links.map((a) => a.attributes('data-state'))).toEqual([
      'done',
      'attention',
      'current',
      'upcoming',
    ])
    expect(links[1]?.text()).toContain('needs attention')
  })

  it('marks the open step for assistive tech', () => {
    const links = render(false, 'design').findAll('a')
    expect(links[0]?.attributes('aria-current')).toBe('step')
    expect(links[1]?.attributes('aria-current')).toBeUndefined()
  })

  it('mentions links on Share only when certificates are verifiable', () => {
    expect(render(false).findAll('a')[3]?.text()).toContain('Files')
    expect(render(false).findAll('a')[3]?.text()).not.toContain('Links')
    expect(render(true).findAll('a')[3]?.text()).toContain('Links and files')
  })
})
