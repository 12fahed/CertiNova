import { inject, type InjectionKey } from 'vue'
import type { DirectoryClient } from '@certinova/directory-client'
import type { CheckResult } from '@/lib/check.ts'
import type { QrReader } from '@/lib/qr/reader.ts'
import type * as RedrawModule from '@/lib/redraw/index.ts'

/** What the page runs on. main.ts wires the real ones; tests provide fakes. */
export interface VerifyServices {
  /** Null when the page was built without a directory URL. */
  readonly directory: Pick<DirectoryClient, 'design' | 'report'> | null
  check(fragment: string): Promise<CheckResult>
  qrReader(): Promise<QrReader>
  /** The lazy redraw module. */
  loadRedraw(): Promise<Pick<typeof RedrawModule, 'openPublishedDesign'>>
}

export const servicesKey: InjectionKey<VerifyServices> = Symbol('verify-services')

export function useServices(): VerifyServices {
  const services = inject(servicesKey)
  if (!services) throw new Error('verify services are not provided')
  return services
}
