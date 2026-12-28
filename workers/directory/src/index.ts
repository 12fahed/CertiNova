import { createApp } from './app.ts'
import type { Bindings } from './bindings.ts'
import { createDeps } from './deps.ts'
import { createScheduled } from './scheduled.ts'

const app = createApp(createDeps)

export default {
  fetch: app.fetch,
  scheduled: createScheduled(createDeps),
} satisfies ExportedHandler<Bindings>
