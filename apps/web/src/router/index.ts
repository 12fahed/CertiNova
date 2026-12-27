import { createRouter, createWebHistory, type Router, type RouterHistory } from 'vue-router'
import { routes } from './routes.ts'

export function createAppRouter(
  history: RouterHistory = createWebHistory(import.meta.env.BASE_URL),
) {
  const router = createRouter({
    history,
    routes,
    scrollBehavior: (to, _from, saved) => saved ?? (to.hash ? { el: to.hash } : { top: 0 }),
  })
  router.afterEach((to) => {
    if (typeof document === 'undefined') return
    document.title = to.meta.title ? `${to.meta.title} · CertiNova` : 'CertiNova'
  })
  return router
}

/** Sign-in, invites and team pages do not exist in builds without accounts. */
export function guardAccountRoutes(router: Router, enabled: () => boolean): void {
  router.beforeEach((to) => {
    if (to.matched.some((record) => record.meta.accounts) && !enabled()) return { path: '/' }
    return true
  })
}
