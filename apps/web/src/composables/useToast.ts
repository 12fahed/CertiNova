import { readonly, shallowRef } from 'vue'

export interface Toast {
  readonly id: number
  readonly message: string
}

const current = shallowRef<Toast | null>(null)
let nextId = 0
let timer: ReturnType<typeof setTimeout> | undefined

const SHOWN_MS = 8000

function hideAfter(toast: Toast, ms: number): void {
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (current.value === toast) current.value = null
  }, ms)
}

/** Shows a short message at the top of the screen, e.g. after a page that did it is gone. */
export function showToast(message: string, ms = SHOWN_MS): void {
  const toast = { id: ++nextId, message }
  current.value = toast
  hideAfter(toast, ms)
}

/** The pointer or focus is on the toast: it stays until let go (WCAG 2.2.1). */
export function holdToast(): void {
  clearTimeout(timer)
}

export function releaseToast(): void {
  if (current.value) hideAfter(current.value, SHOWN_MS)
}

export function dismissToast(): void {
  clearTimeout(timer)
  current.value = null
}

export function useToast() {
  return { toast: readonly(current), dismiss: dismissToast, hold: holdToast, release: releaseToast }
}
