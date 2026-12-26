import { onMounted, onScopeDispose, ref, watch, type Ref } from 'vue'
import { createScenePainter } from '@/lib/render/scene-painter.ts'
import type { StudioContext } from './useStudio.ts'

/** Device pixels per CSS pixel, following zoom and moves between screens. */
export function useDevicePixelRatio(): Readonly<Ref<number>> {
  const dpr = ref(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)
  if (typeof window === 'undefined' || !window.matchMedia) return dpr
  let media: MediaQueryList | null = null
  const listen = (): void => {
    media?.removeEventListener('change', update)
    media = window.matchMedia(`(resolution: ${dpr.value}dppx)`)
    media.addEventListener('change', update)
  }
  function update(): void {
    dpr.value = window.devicePixelRatio || 1
    listen()
  }
  listen()
  onScopeDispose(() => media?.removeEventListener('change', update))
  return dpr
}

/**
 * Connects a canvas element to the studio: follows its size, lays out and paints the current
 * document with the previewed row at the viewport's zoom, and keeps the latest layout report on
 * the studio.
 */
export function useCanvasHost(
  studio: StudioContext,
  container: Ref<HTMLElement | null>,
  canvas: Ref<HTMLCanvasElement | null>,
): void {
  const dpr = useDevicePixelRatio()
  const painter = createScenePainter({
    service: studio.render,
    onLayout: (result) => {
      studio.layout.value = result
    },
    onError: (error) => console.error('Studio render failed', error),
  })

  watch(
    [studio.session.document, studio.previewRow, studio.previewPhotos],
    ([doc, row, photos]) => painter.setDocument(doc, row ? { row, ...(photos && { photos }) } : {}),
    { immediate: true },
  )

  watch(
    [studio.viewport.state, studio.viewport.size, dpr, canvas],
    ([viewport, size, ratio, element]) => {
      if (element) painter.setView(element, { viewport, ...size, dpr: ratio })
    },
    { immediate: true },
  )

  let observer: ResizeObserver | null = null
  onMounted(() => {
    const element = container.value
    if (!element) return
    const measure = (): void => {
      const rect = element.getBoundingClientRect()
      studio.viewport.setSize({ width: rect.width, height: rect.height })
    }
    measure()
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(element)
    }
  })

  onScopeDispose(() => {
    observer?.disconnect()
    painter.dispose()
  })
}
