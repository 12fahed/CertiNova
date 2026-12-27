import { unzipSync } from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import { startGenerate, type GenerateProgress } from './generate.ts'
import type { GenerateJob } from './job.ts'
import { ThreadFailure, createThreadPool, type ThreadPool, type ThreadPort } from './pool.ts'
import type { ThreadCommand, ThreadContext } from './protocol.ts'
import { createMemorySink, type OutputSink } from './sinks.ts'
import { memoryAssets, testDesign, testRows } from './testing.ts'

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

interface Call {
  readonly command: ThreadCommand
  resolve(value: unknown): void
  reject(error: Error): void
}

/** A pool whose render calls wait until the test answers them. */
function fakePool(size = 1) {
  const calls: Call[] = []
  let disposed = false
  const pool: ThreadPool = {
    size,
    fellBack: false,
    run(command) {
      return new Promise((resolve, reject) => {
        if (disposed) reject(new ThreadFailure('closed'))
        else
          calls.push({
            command: command as ThreadCommand,
            resolve: resolve as (value: unknown) => void,
            reject,
          })
      })
    },
    pick: () => 0,
    dispose: vi.fn(() => {
      disposed = true
      for (const call of calls.splice(0)) call.reject(new ThreadFailure('closed'))
    }),
  }
  const answer = (call: Call) => {
    const command = call.command as ThreadCommand<'render'>
    call.resolve({
      files: command.rows.map((row) => ({ index: row.index, value: new Uint8Array([row.index]) })),
    })
  }
  return {
    pool,
    calls,
    /** Answers every waiting call. */
    flush() {
      for (const call of calls.splice(0)) answer(call)
    },
  }
}

const job: GenerateJob = {
  kind: 'plain',
  design: testDesign(),
  rows: testRows(10),
  format: { type: 'pdf-zip' },
  projectTitle: 'P',
  issueDate: new Date(Date.UTC(2027, 2, 28)),
}

function start(fake: ReturnType<typeof fakePool>, sink: OutputSink, now = () => 0) {
  const progress: GenerateProgress[] = []
  const controller = startGenerate(job, {
    assets: memoryAssets(),
    sink,
    pool: async () => fake.pool,
    chunkSize: 1,
    now,
    onProgress: (p) => progress.push(p),
  })
  return { controller, progress }
}

const target = { name: 'P.zip', mime: 'application/zip', extension: 'zip' } as const

describe('control', () => {
  it('keeps at most two chunks per thread in flight', async () => {
    const fake = fakePool(2)
    start(fake, createMemorySink(target))
    await vi.waitFor(() => expect(fake.calls).toHaveLength(4))
    await tick()
    expect(fake.calls).toHaveLength(4)
  })

  it('pauses handing out rows, resumes, and finishes in order', async () => {
    const fake = fakePool()
    const { controller } = start(fake, createMemorySink(target))
    await vi.waitFor(() => expect(fake.calls).toHaveLength(2))
    controller.pause()
    expect(controller.state).toBe('paused')
    fake.flush()
    await vi.waitFor(() => expect(controller.progress().done).toBe(2))
    await tick()
    expect(fake.calls).toHaveLength(0)
    expect(controller.progress()).toMatchObject({ state: 'paused', ratePerSecond: null })

    controller.resume()
    expect(controller.state).toBe('running')
    while (controller.progress().done < 10) {
      await vi.waitFor(() => expect(fake.calls.length).toBeGreaterThan(0))
      fake.flush()
      await tick()
    }
    const result = await controller.result
    expect(result.status).toBe('done')
    expect(controller.state).toBe('done')
    const blob = (result.output as { blob: Blob }).blob
    const entries = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    expect(Object.values(entries).map((bytes) => bytes[0])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('cancels: stops the threads and discards the output', async () => {
    const fake = fakePool()
    const sink = createMemorySink(target)
    const abort = vi.spyOn(sink, 'abort')
    const usage = { generate: vi.fn() }
    const controller = startGenerate(job, {
      assets: memoryAssets(),
      sink,
      pool: async () => fake.pool,
      chunkSize: 1,
      usage,
    })
    await vi.waitFor(() => expect(fake.calls).toHaveLength(2))
    fake.flush()
    await vi.waitFor(() => expect(controller.progress().done).toBe(2))
    controller.cancel()
    const result = await controller.result
    expect(result.status).toBe('cancelled')
    expect(result.output).toBeNull()
    expect(fake.pool.dispose).toHaveBeenCalled()
    expect(abort).toHaveBeenCalled()
    expect(usage.generate).not.toHaveBeenCalled()
    expect(controller.state).toBe('cancelled')
    controller.resume()
    expect(controller.state).toBe('cancelled')
  })

  it('cancels while paused', async () => {
    const fake = fakePool()
    const { controller } = start(fake, createMemorySink(target))
    controller.pause()
    await tick()
    controller.cancel()
    expect((await controller.result).status).toBe('cancelled')
  })

  it('reports the rate over a sliding window and the time left', async () => {
    const fake = fakePool()
    let time = 0
    const { controller, progress } = start(fake, createMemorySink(target), () => time)
    for (let done = 0; done < 4;) {
      await vi.waitFor(() => expect(fake.calls.length).toBeGreaterThan(0))
      time += 500
      const pending = fake.calls.length
      fake.flush()
      done += pending
      await vi.waitFor(() => expect(controller.progress().done).toBe(done))
    }
    const last = progress.at(-1)!
    expect(last.state).toBe('running')
    expect(last.ratePerSecond).toBeGreaterThan(0)
    expect(last.secondsLeft).toBeCloseTo((10 - last.done) / last.ratePerSecond!, 5)
    expect(last).toMatchObject({ total: 10, threads: 1, failed: 0 })
    controller.cancel()
    await controller.result
  })

  it('fails the job when the output cannot be written', async () => {
    const fake = fakePool()
    const sink = createMemorySink(target)
    sink.write = async () => {
      throw new Error('disk full')
    }
    const { controller } = start(fake, sink)
    await vi.waitFor(() => expect(fake.calls.length).toBeGreaterThan(0))
    fake.flush()
    const result = await controller.result
    expect(result).toMatchObject({ status: 'failed', error: { message: 'disk full' } })
    expect(fake.pool.dispose).toHaveBeenCalled()
  })
})

describe('thread pool', () => {
  const context = {} as ThreadContext

  function port(behaviour: {
    init?: () => Promise<unknown>
    run?: (command: ThreadCommand) => Promise<unknown>
  }): ThreadPort & { disposed: boolean } {
    const out = {
      onFailure: null,
      disposed: false,
      request: (command: ThreadCommand) =>
        command.type === 'init'
          ? (behaviour.init?.() ?? Promise.resolve({ ready: true }))
          : (behaviour.run?.(command) ?? Promise.resolve({ files: [] })),
      dispose() {
        out.disposed = true
      },
    }
    return out as ThreadPort & { disposed: boolean }
  }

  it('falls back to the page once when no worker starts', async () => {
    const log = vi.fn()
    const page = port({ run: async () => ({ files: ['page'] }) })
    const pool = await createThreadPool({
      size: 3,
      open: () => port({ init: () => Promise.reject(new Error('no wasm')) }),
      fallback: () => page,
      context,
      log,
    })
    expect(pool.fellBack).toBe(true)
    expect(pool.size).toBe(1)
    expect(log).toHaveBeenCalledOnce()
    expect(await pool.run({ type: 'render', rows: [], assets: {} })).toEqual({ files: ['page'] })
  })

  it('keeps the workers that started', async () => {
    let n = 0
    const pool = await createThreadPool({
      size: 3,
      open: () => port(n++ === 1 ? { init: () => Promise.reject(new Error('x')) } : {}),
      fallback: () => port({}),
      context,
    })
    expect(pool.size).toBe(2)
    expect(pool.fellBack).toBe(false)
  })

  it('runs a stateless command again on another thread when one breaks', async () => {
    let n = 0
    const ports = [
      port({ run: () => Promise.reject(new ThreadFailure('crashed')) }),
      port({ run: async () => ({ files: ['second'] }) }),
    ]
    const pool = await createThreadPool({ size: 2, open: () => ports[n++]!, context })
    ports[0]!.onFailure = null
    const reply = await pool
      .run({ type: 'render', rows: [], assets: {} }, { thread: 0 })
      .catch((error: unknown) => error)
    expect(reply).toEqual({ files: ['second'] })
    await expect(pool.run({ type: 'part-save', part: 0 }, { thread: 0 })).rejects.toBeInstanceOf(
      ThreadFailure,
    )
  })

  it('throws when nothing can draw', async () => {
    await expect(
      createThreadPool({
        size: 1,
        open: () => {
          throw new Error('no workers')
        },
        context,
        log: () => undefined,
      }),
    ).rejects.toMatchObject({ code: 'thread_failed' })
  })
})
