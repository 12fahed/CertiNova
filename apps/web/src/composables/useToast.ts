import { readonly, shallowRef } from 'vue'

export interface Toast {
  readonly id: number
  readonly message: string
}

const current = shallowRef<Toast | null>(null)
let nextId = 0
let timer: ReturnType<typeof setTimeout> | undefined

/** Shows a short message at the top of the screen, e.g. after a page that did it is gone. */
export function showToast(message: string, ms = 8000): void {
  clearTimeout(timer)
  const toast = { id: ++nextId, message }
  current.value = toast
  timer = setTimeout(() => {
    if (current.value === toast) current.value = null
  }, ms)
}

export function dismissToast(): void {
  clearTimeout(timer)
  current.value = null
}

export function useToast() {
  return { toast: readonly(current), dismiss: dismissToast }
}
