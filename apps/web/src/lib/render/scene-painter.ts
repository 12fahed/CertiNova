import type { DesignDocument, Failure, LayoutResult, Scene } from '@certinova/render'
import { paintScene, type PaintResources } from '@certinova/render/canvas'
import { paintTransform, type ViewportState } from '@/lib/studio/viewport.ts'
import type { LayoutOptions, RenderService } from './render-service.ts'

export interface CanvasView {
  readonly viewport: ViewportState
  /** CSS px. */
  readonly width: number
  readonly height: number
  readonly dpr: number
}

type PaintCanvas = HTMLCanvasElement | OffscreenCanvas

export interface ScenePainterOptions {
  readonly service: Pick<RenderService, 'layout' | 'resources'>
  /** Called with each laid-out document: reports for overflow warnings (stage C). */
  readonly onLayout?: (result: LayoutResult | Failure, design: DesignDocument) => void
  readonly onError?: (error: unknown) => void
  readonly requestFrame?: (run: () => void) => number
  readonly cancelFrame?: (handle: number) => void
  readonly paint?: typeof paintScene
}

export interface ScenePainter {
  /** Lays out again. Edits faster than layout skip to the newest document. */
  setDocument(design: DesignDocument | null, options?: LayoutOptions): void
  setView(canvas: PaintCanvas, view: CanvasView): void
  /** Resolves once the newest document is laid out and painted. */
  idle(): Promise<void>
  dispose(): void
}

interface Shown {
  readonly scene: Scene
  resources: PaintResources
  scale: number
}

/**
 * Keeps a canvas in step with a document and a viewport. Layout and resource loading are async;
 * painting is sync on the next animation frame. Results for older documents are dropped.
 */
export function createScenePainter(options: ScenePainterOptions): ScenePainter {
  const requestFrame = options.requestFrame ?? ((run) => requestAnimationFrame(run))
  const cancelFrame = options.cancelFrame ?? ((handle) => cancelAnimationFrame(handle))
  const paint = options.paint ?? paintScene

  let design: DesignDocument | null = null
  let layoutOptions: LayoutOptions = {}
  let seq = 0
  // The newest document seq a layout was attempted for, whether it worked or not.
  let attempted = 0
  let shown: Shown | null = null
  let layingOut = false
  let refreshing = false
  let canvas: PaintCanvas | null = null
  let view: CanvasView | null = null
  let frame: number | null = null
  let disposed = false
  let waiters: (() => void)[] = []

  const scale = (): number => (view ? view.viewport.zoom * view.dpr : 1)

  function settleWaiters(): void {
    if (layingOut || refreshing || frame !== null || (design && attempted !== seq)) return
    const done = waiters
    waiters = []
    for (const resolve of done) resolve()
  }

  function schedulePaint(): void {
    if (disposed || frame !== null) return
    frame = requestFrame(() => {
      frame = null
      draw()
      settleWaiters()
    })
  }

  function draw(): void {
    if (!canvas || !view) return
    const width = Math.max(1, Math.round(view.width * view.dpr))
    const height = Math.max(1, Math.round(view.height * view.dpr))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    const context = canvas.getContext('2d') as CanvasRenderingContext2D | null
    if (!context) return
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, width, height)
    if (!shown || !design) return
    paint(context, shown.scene, shown.resources, paintTransform(view.viewport, view.dpr))
  }

  async function layoutLatest(): Promise<void> {
    if (layingOut || disposed) return
    layingOut = true
    try {
      while (design && attempted !== seq && !disposed) {
        const runSeq = seq
        const runDesign = design
        attempted = runSeq
        try {
          const result = await options.service.layout(runDesign, layoutOptions)
          options.onLayout?.(result.ok ? result.value : result, runDesign)
          if (!result.ok || runSeq !== seq) continue
          const runScale = scale()
          const resources = await options.service.resources(result.value.scene, runScale)
          if (runSeq !== seq) continue
          shown = { scene: result.value.scene, resources, scale: runScale }
          schedulePaint()
          if (shown.scale !== scale()) void refreshResources()
        } catch (error) {
          options.onError?.(error)
        }
      }
    } finally {
      layingOut = false
      settleWaiters()
    }
  }

  /** PDF templates are rasterised for a scale: fetch a sharper one after zooming. */
  async function refreshResources(): Promise<void> {
    if (refreshing || !shown || disposed) return
    refreshing = true
    try {
      while (shown && shown.scale !== scale() && !disposed) {
        const target: Shown = shown
        const runScale = scale()
        const resources = await options.service.resources(target.scene, runScale)
        if (shown !== target) break
        target.resources = resources
        target.scale = runScale
        schedulePaint()
      }
    } finally {
      refreshing = false
      settleWaiters()
    }
  }

  return {
    setDocument(next, nextOptions = {}) {
      if (next === design && nextOptions === layoutOptions) return
      design = next
      layoutOptions = nextOptions
      seq++
      if (!next) {
        attempted = seq
        shown = null
        schedulePaint()
        return
      }
      void layoutLatest()
    },
    setView(nextCanvas, nextView) {
      canvas = nextCanvas
      view = nextView
      schedulePaint()
      if (shown && shown.scene.background.kind === 'pdf' && shown.scale !== scale()) {
        void refreshResources()
      }
    },
    idle() {
      return new Promise((resolve) => {
        waiters.push(resolve)
        settleWaiters()
      })
    },
    dispose() {
      disposed = true
      if (frame !== null) cancelFrame(frame)
      frame = null
      const done = waiters
      waiters = []
      for (const resolve of done) resolve()
    },
  }
}
