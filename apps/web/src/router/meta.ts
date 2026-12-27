import type { StepId } from '@/lib/project-steps.ts'

declare module 'vue-router' {
  interface RouteMeta {
    /** Document title, before " · CertiNova". */
    title?: string
    /** The project step this screen belongs to. */
    step?: StepId
    /** Only with accounts configured (web builds with the Supabase variables). */
    accounts?: boolean
  }
}

export {}
