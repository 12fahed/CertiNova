import { createRouter, createWebHistory, type RouterHistory } from 'vue-router'
import { routes } from './routes.ts'

export function createAppRouter(
  history: RouterHistory = createWebHistory(import.meta.env.BASE_URL),
) {
  const router = createRouter({
    history,
    routes,
    scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
  })
  router.afterEach((to) => {
    if (typeof document === 'undefined') return
    document.title = to.meta.title ? `${to.meta.title} · CertiNova` : 'CertiNova'
  })
  return router
}
