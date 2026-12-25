# 008. Use Vue 3, Tailwind 4 and shadcn-vue

- Status: Accepted
- Date: 2026-12-08

## Context

The UI includes a design editor, data tables, forms and a verify page. It must be fast to load, work offline and be easy for new contributors.

The first version used Next.js and React. Server-side rendering has no use in a local-first app that must run offline. The server revamp used Vue 3 with Frappe UI. Frappe UI has a small community and few components for an editor.

Options that we considered:

- React with shadcn/ui. Large community, but the maintainer prefers Vue.
- Vue 3 with Frappe UI. Known from the revamp, but limited.
- Vue 3 with shadcn-vue. Components are copied into the repo, so we own and change them. Built on Reka UI for accessibility.
- Svelte. Small output, but a smaller contributor pool.

## Decision

We use Vue 3 with the Composition API and TypeScript.
We use Vite to build.
We use Tailwind CSS 4 for styles.
We use shadcn-vue for components and Lucide for icons.
Shared components live in `packages/ui`.

## Consequences

- One UI stack for `apps/web`, `apps/verify` and the later desktop app.
- shadcn-vue components are source code in our repo. We must update them by hand.
- Tailwind 4 uses CSS-first configuration. Some older plugins and guides do not apply.
- Contributors who know only React must learn Vue.
