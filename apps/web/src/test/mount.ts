import { defineComponent, h, type Component, type Plugin } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'
import { TooltipProvider } from '@/components/ui/tooltip/index.ts'
import { createCapabilities } from '@/composables/useCapabilities.ts'
import type { AuthState } from '@/lib/capabilities.ts'

export interface PageOptions {
  /** Where the page is mounted, e.g. `/sign-in?next=/members`. */
  path: string
  /** Route pattern for the page. Default: the path without query or hash. */
  pattern?: string
  auth?: AuthState
  plugins?: Plugin[]
  /** Runs in the harness's setup, e.g. to provide a session. */
  provide?: () => void
}

/** Mounts one page at `path` with a memory router that accepts any other path too. */
export async function mountPage(page: Component, options: PageOptions) {
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: options.pattern ?? options.path.split(/[?#]/)[0]!, component: page },
      { path: '/:other(.*)*', component: { render: () => h('p', 'elsewhere') } },
    ],
  })
  await router.push(options.path)
  const Harness = defineComponent({
    setup() {
      options.provide?.()
      return () => h(TooltipProvider, null, { default: () => h(RouterView) })
    },
  })
  const wrapper = mount(Harness, {
    attachTo: document.body,
    global: {
      plugins: [
        router,
        createCapabilities({ platform: 'web', auth: options.auth ?? 'signed-out' }),
        ...(options.plugins ?? []),
      ],
    },
  })
  await flushPromises()
  return { wrapper, router }
}

export const byText = (root: ParentNode, selector: string, text: RegExp) =>
  [...root.querySelectorAll<HTMLElement>(selector)].find((el) => text.test(el.textContent ?? ''))
