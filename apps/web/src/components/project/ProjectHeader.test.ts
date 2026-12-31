// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import ProjectHeader from './ProjectHeader.vue'

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
})

function render(testBlocked: string | null) {
  return mount(ProjectHeader, {
    props: {
      name: 'Hackathon',
      crumbs: [],
      status: 'Saved on this device',
      issueTo: '/projects/p1/issue',
      testBlocked,
    },
    global: { plugins: [router] },
  })
}

const testButton = (wrapper: ReturnType<typeof render>) =>
  wrapper.findAll('button').find((b) => b.text() === 'Test export')!

describe('ProjectHeader', () => {
  it('asks for a test export when the project has a design and a list', async () => {
    const wrapper = render(null)
    expect(testButton(wrapper).attributes('disabled')).toBeUndefined()
    await testButton(wrapper).trigger('click')
    expect(wrapper.emitted('test-export')).toHaveLength(1)
  })

  it('turns Test export off and says why', async () => {
    const wrapper = render('Make a design first.')
    const button = testButton(wrapper)
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.attributes('title')).toBe('Make a design first.')
    await button.trigger('click')
    expect(wrapper.emitted('test-export')).toBeUndefined()
  })
})
