const query = '(prefers-color-scheme: dark)'

export function followSystemColorScheme(root: HTMLElement = document.documentElement): void {
  const media = window.matchMedia(query)
  const apply = (): void => {
    root.classList.toggle('dark', media.matches)
  }
  apply()
  media.addEventListener('change', apply)
}
