import { readonly, shallowRef } from 'vue'
import { normaliseReasons, type SupportReason } from '@/lib/browser-support.ts'

const reasons = shallowRef<SupportReason[]>([])

/**
 * Shows the full-page "browser not supported" screen. Feed it the startup feature check or the
 * storage layer's `unsupported` reason codes; unknown codes show a generic message.
 */
export function reportUnsupported(codes: readonly string[]): void {
  reasons.value = normaliseReasons([...reasons.value, ...codes])
}

export function useSupportGate() {
  return { reasons: readonly(reasons) }
}

export function resetSupportGate(): void {
  reasons.value = []
}
