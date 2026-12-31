import { nextTick } from 'vue'

/**
 * After a submit with mistakes: focuses the form's first field marked invalid, so its error
 * (wired with aria-describedby) is read out. Call it before any await in the submit handler.
 */
export function focusFirstInvalid(event: Event): Promise<void> {
  const form = event.currentTarget
  return nextTick(() => {
    if (form instanceof HTMLElement) {
      form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    }
  })
}
