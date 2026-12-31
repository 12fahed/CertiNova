import { inject, type App, type InjectionKey } from 'vue'
import {
  DEFAULT_VERIFY_ORIGIN,
  chooseOutputSink,
  createMemorySink,
  expectedSinkKind,
  noUsageReporter,
  startGenerate,
  webPool,
  type FolderSink,
  type OutputSink,
  type OutputTarget,
  type PoolFactory,
  type SinkKind,
  type UsageReporter,
} from '@/lib/generate/index.ts'
import { downloadBlob } from '@/lib/download.ts'

/** What the Issue screen runs on. Tests swap the threads, the sinks and the clock. */
export interface IssueEnv {
  readonly start: typeof startGenerate
  readonly pool: PoolFactory
  /** Call in the click handler: it may open a save dialog. Null when the person closes it. */
  readonly chooseSink: (target: OutputTarget) => Promise<OutputSink | null>
  /**
   * Desktop: asks for a folder that gets one file per certificate. Null when the platform has
   * no folders; the dialog answers null when the person closes it.
   */
  readonly chooseFolder: ((name: string) => Promise<FolderSink | null>) | null
  /** Test exports are small: always in memory, then downloaded. */
  readonly memorySink: (target: OutputTarget) => OutputSink
  readonly sinkKind: () => SinkKind
  readonly download: (blob: Blob, name: string) => void
  /** Queues anonymous `generate` events (ADR 019). Tests and the default report nothing. */
  readonly usage: UsageReporter
  readonly verifyOrigin: string
  readonly now: () => Date
}

export const defaultIssueEnv: IssueEnv = {
  start: startGenerate,
  pool: webPool,
  chooseSink: chooseOutputSink,
  chooseFolder: null,
  memorySink: createMemorySink,
  sinkKind: expectedSinkKind,
  download: downloadBlob,
  usage: noUsageReporter,
  verifyOrigin: DEFAULT_VERIFY_ORIGIN,
  now: () => new Date(),
}

const key: InjectionKey<IssueEnv> = Symbol('issue-env')

export function issueEnvPlugin(overrides: Partial<IssueEnv>) {
  return {
    install(app: App): void {
      app.provide(key, { ...defaultIssueEnv, ...overrides })
    },
  }
}

export function useIssueEnv(): IssueEnv {
  return inject(key, defaultIssueEnv)
}
