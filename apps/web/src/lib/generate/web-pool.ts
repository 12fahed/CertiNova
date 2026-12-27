import { createWebFontSource } from '@certinova/fonts'
import type { PoolFactory } from './generate.ts'
import { createThreadHandler } from './handler.ts'
import { createThreadPool, handlerPort, threadCount, workerPort, type ThreadPort } from './pool.ts'
import { createThreadRenderer } from './renderer.ts'

/** A drawing thread in a module worker with its own HarfBuzz, fonts and painters. */
export function openGenerateWorker(): ThreadPort {
  return workerPort(
    new Worker(new URL('./generate.worker.ts', import.meta.url), {
      type: 'module',
      name: 'certinova-generate',
    }),
  )
}

const macrotask = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

/** Fallback: draws on the page, yielding between rows. */
export function openPageThread(): ThreadPort {
  return handlerPort(
    createThreadHandler(
      createThreadRenderer({ fonts: createWebFontSource(), betweenRows: macrotask }),
    ),
  )
}

/** clamp(cores − 1, 1, 4) workers, or the page when no worker starts. */
export const webPool: PoolFactory = (context) =>
  createThreadPool({
    size: threadCount(),
    open: openGenerateWorker,
    fallback: openPageThread,
    context,
  })
