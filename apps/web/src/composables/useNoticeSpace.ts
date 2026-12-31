import { onBeforeUnmount, watch, type Ref } from 'vue'

/**
 * While a fixed notice at the bottom shows, the page keeps room for it at the end, and focus
 * scrolls clear of it, so it never hides the last controls or the focused one. Each notice has
 * its own variable; main.css keeps room for the tallest.
 */
export function useNoticeSpace(
  element: Readonly<Ref<HTMLElement | null>>,
  variable: '--usage-notice-space' | '--update-notice-space',
): void {
  let observer: ResizeObserver | null = null
  function release(): void {
    observer?.disconnect()
    observer = null
    document.documentElement.style.removeProperty(variable)
  }
  watch(
    element,
    (current) => {
      release()
      if (!current) return
      // 12px from the bottom edge, and 12px of air above it.
      const measure = () =>
        document.documentElement.style.setProperty(variable, `${current.offsetHeight + 24}px`)
      measure()
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(measure)
        observer.observe(current)
      }
    },
    { flush: 'post' },
  )
  onBeforeUnmount(release)
}
