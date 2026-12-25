import { Hono } from 'hono'
import type { Bindings } from './bindings.ts'

export const app = new Hono<{ Bindings: Bindings }>()

app.get('/health', (c) => c.json({ status: 'ok' }))
