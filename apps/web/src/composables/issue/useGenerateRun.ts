import { computed, ref, shallowRef, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import type {
  GenerateController,
  GenerateDeps,
  GenerateJob,
  GenerateProgress,
  GenerateResult,
  SavedOutput,
} from '@/lib/generate/index.ts'
import type { IssueEnv } from './useIssueEnv.ts'

/** `issue`: a new batch. `test`: a test export. `again`: an issued batch drawn again. */
export type RunPurpose = 'issue' | 'test' | 'again'

export interface RunInfo {
  readonly purpose: RunPurpose
  readonly total: number
  /** The batch being issued or drawn again. */
  readonly batchId?: string
}

/** What the finished card shows besides the engine's result. */
export interface RunEnd {
  readonly result: GenerateResult
  /** The file, when the run made one and it was not cancelled. */
  readonly output: SavedOutput | null
  /** Set when saving the batch failed after drawing. */
  readonly error: string | null
  readonly batchId: string | null
}

export interface GenerateRun {
  readonly phase: Ref<'idle' | 'running' | 'finished'>
  readonly info: ShallowRef<RunInfo | null>
  readonly progress: ShallowRef<GenerateProgress | null>
  /** Names of the latest certificates drawn, newest last. */
  readonly recent: ShallowRef<readonly string[]>
  readonly end: ShallowRef<RunEnd | null>
  readonly running: ComputedRef<boolean>
  readonly paused: ComputedRef<boolean>
  /** Runs one job. Rejects only when another run is on. */
  start(info: RunInfo, job: GenerateJob, deps: Omit<GenerateDeps, 'pool'>): Promise<GenerateResult>
  finish(end: RunEnd): void
  pause(): void
  resume(): void
  cancel(): void
  dismiss(): void
}

const RECENT = 4

/** One run at a time: its progress, pause, resume and cancel, and how it ended. */
export function createGenerateRun(env: Pick<IssueEnv, 'start' | 'pool'>): GenerateRun {
  const phase = ref<'idle' | 'running' | 'finished'>('idle')
  const info = shallowRef<RunInfo | null>(null)
  const progress = shallowRef<GenerateProgress | null>(null)
  const recent = shallowRef<readonly string[]>([])
  const end = shallowRef<RunEnd | null>(null)
  const paused = ref(false)
  let controller: GenerateController | null = null

  async function start(
    next: RunInfo,
    job: GenerateJob,
    deps: Omit<GenerateDeps, 'pool'>,
  ): Promise<GenerateResult> {
    if (phase.value === 'running') throw new Error('A batch is already running')
    phase.value = 'running'
    info.value = next
    end.value = null
    recent.value = []
    paused.value = false
    progress.value = {
      state: 'starting',
      done: 0,
      failed: 0,
      total: next.total,
      ratePerSecond: null,
      secondsLeft: null,
      threads: 0,
    }
    const run = env.start(job, {
      ...deps,
      pool: env.pool,
      onProgress(p) {
        progress.value = p
        deps.onProgress?.(p)
      },
      onRows(rows) {
        const names = rows.filter((row) => row.status === 'ok').map((row) => row.name)
        if (names.length > 0) recent.value = [...recent.value, ...names].slice(-RECENT)
        deps.onRows?.(rows)
      },
    })
    controller = run
    const result = await run.result
    controller = null
    paused.value = false
    progress.value = { ...run.progress(), state: result.status }
    return result
  }

  return {
    phase,
    info,
    progress,
    recent,
    end,
    running: computed(() => phase.value === 'running'),
    paused: computed(() => paused.value),
    start,
    finish(value) {
      end.value = value
      phase.value = 'finished'
    },
    pause() {
      if (!controller) return
      paused.value = true
      controller.pause()
    },
    resume() {
      if (!controller) return
      paused.value = false
      controller.resume()
    },
    cancel: () => controller?.cancel(),
    dismiss() {
      if (phase.value === 'running') return
      phase.value = 'idle'
      info.value = null
      progress.value = null
      end.value = null
      recent.value = []
    },
  }
}
