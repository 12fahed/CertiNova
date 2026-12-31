// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { focusContentIfLost } from './index.ts'

afterEach(() => {
  document.body.innerHTML = ''
})

function page(): { main: HTMLElement; button: HTMLButtonElement } {
  document.body.innerHTML = '<button>Settings</button><main id="main" tabindex="-1"></main>'
  return { main: document.getElementById('main')!, button: document.querySelector('button')! }
}

describe('focusContentIfLost', () => {
  it('focuses the content when the focused control went away', () => {
    const { main } = page()
    focusContentIfLost()
    expect(document.activeElement).toBe(main)
  })

  it('leaves focus that is still on the screen', () => {
    const { button } = page()
    button.focus()
    focusContentIfLost()
    expect(document.activeElement).toBe(button)
  })
})
