export type ColorSchemePreference = 'system' | 'light' | 'dark'

const query = '(prefers-color-scheme: dark)'
const storageKey = 'certinova:color-scheme'

let preference: ColorSchemePreference = 'system'
let media: MediaQueryList | null = null
let target: HTMLElement | null = null

function apply(): void {
  if (!target) return
  const dark = preference === 'dark' || (preference === 'system' && media?.matches === true)
  target.classList.toggle('dark', dark)
}

function readStored(): ColorSchemePreference {
  try {
    const value = localStorage.getItem(storageKey)
    return value === 'light' || value === 'dark' ? value : 'system'
  } catch {
    return 'system'
  }
}

export function followSystemColorScheme(root: HTMLElement = document.documentElement): void {
  target = root
  preference = readStored()
  media = window.matchMedia(query)
  media.addEventListener('change', apply)
  apply()
}

export function getColorSchemePreference(): ColorSchemePreference {
  return preference
}

export function setColorSchemePreference(next: ColorSchemePreference): void {
  preference = next
  try {
    if (next === 'system') localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, next)
  } catch {
    // Storage can be blocked; the choice still applies for this visit.
  }
  apply()
}
