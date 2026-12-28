// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { focusFirstInvalid } from './focus-invalid.ts'

afterEach(() => {
  document.body.innerHTML = ''
})

describe('focusFirstInvalid', () => {
  it('focuses the first field marked invalid', async () => {
    document.body.innerHTML =
      '<form><input id="a"><input id="b" aria-invalid="true"><input id="c" aria-invalid="true"><button>Go</button></form>'
    const form = document.querySelector('form')!
    let done: Promise<void> = Promise.resolve()
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      done = focusFirstInvalid(event)
    })
    form.querySelector('button')!.focus()
    form.dispatchEvent(new Event('submit', { cancelable: true }))
    await done
    expect(document.activeElement?.id).toBe('b')
  })
})
