import { LIMITS as API_LIMITS } from '@certinova/directory-client'

// Product limits. The shared ones are part of the API contract; keep README.md in step.
export const LIMITS = {
  ...API_LIMITS,
  jsonBytes: 512 * 1024,
  reportsPerReporterPerDay: 10,
} as const
