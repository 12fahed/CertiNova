import type { GenerateKind, OutputFormat } from './job.ts'

export interface UsageEvent {
  readonly kind: Exclude<GenerateKind, 'sample'>
  /** Certificates drawn. */
  readonly count: number
  readonly format: OutputFormat['type']
}

/** Told once per finished real run (not test exports). P10 queues these in the outbox. */
export interface UsageReporter {
  generate(event: UsageEvent): void | Promise<void>
}

export const noUsageReporter: UsageReporter = { generate: () => undefined }
