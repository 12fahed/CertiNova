import { onScopeDispose, shallowRef, watch, type Ref, type ShallowRef } from 'vue'
import type { CertificateRecord } from '@certinova/record'
import { loadPublishedDesign, type DesignProblem } from '@/lib/design.ts'
import type { PublishedDesign } from '@/lib/redraw/index.ts'
import type { VerifyServices } from './services.ts'

export type RedrawState =
  | { readonly phase: 'none' }
  | { readonly phase: 'loading' }
  | {
      readonly phase: 'ready'
      readonly src: string
      readonly width: number
      readonly height: number
    }
  | { readonly phase: 'failed'; readonly problem: DesignProblem | 'draw' }

export interface RedrawTarget {
  readonly record: CertificateRecord
  readonly url: string
}

export interface Redraw {
  readonly state: ShallowRef<RedrawState>
  /** Field labels from the published design, once it loaded. */
  readonly labels: ShallowRef<Record<string, string> | null>
}

type Opened = PublishedDesign | DesignProblem | 'draw'

/** Picture width in device pixels: sharp at the figure's size on high-density screens. */
const DRAW_WIDTH = 1600

/**
 * Redraws the certificate from the published design once a result shows. The design is fetched,
 * checked against the record's `d`, and drawn by the lazily loaded render code.
 */
export function useRedraw(
  services: Pick<VerifyServices, 'directory' | 'loadRedraw'>,
  target: Ref<RedrawTarget | null>,
  shownName: Ref<string | null>,
): Redraw {
  const state = shallowRef<RedrawState>({ phase: 'none' })
  const labels = shallowRef<Record<string, string> | null>(null)
  let opened: { target: RedrawTarget; design: Promise<Opened> } | null = null
  let seq = 0
  let objectUrl: string | null = null

  function show(next: RedrawState): void {
    if (objectUrl && (next.phase !== 'ready' || next.src !== objectUrl)) {
      URL.revokeObjectURL(objectUrl)
      objectUrl = null
    }
    if (next.phase === 'ready') objectUrl = next.src
    state.value = next
  }

  async function open(current: RedrawTarget): Promise<Opened> {
    const hash = current.record.designHash
    if (!services.directory || !hash) return 'not_published'
    const loaded = await loadPublishedDesign(services.directory, hash)
    if (!loaded.ok) return loaded.problem
    const module = await services.loadRedraw()
    return module.openPublishedDesign(loaded.bytes)
  }

  async function draw(current: RedrawTarget | null, name: string | null): Promise<void> {
    const mine = ++seq
    if (!current || !current.record.designHash) {
      void release()
      labels.value = null
      show({ phase: 'none' })
      return
    }
    if (opened?.target !== current) {
      void release()
      labels.value = null
      opened = { target: current, design: open(current).catch((): Opened => 'draw') }
    }
    const pending = opened.design
    if (state.value.phase !== 'ready') show({ phase: 'loading' })
    try {
      const design = await pending
      if (mine !== seq) return
      if (typeof design === 'string') {
        show({ phase: 'failed', problem: design })
        return
      }
      labels.value = design.labels
      const picture = await design.draw({
        record: current.record,
        url: current.url,
        shownName: name,
        width: DRAW_WIDTH,
      })
      if (mine !== seq) return
      show({
        phase: 'ready',
        src: URL.createObjectURL(picture.blob),
        width: picture.width,
        height: picture.height,
      })
    } catch {
      if (mine === seq) show({ phase: 'failed', problem: 'draw' })
    }
  }

  async function release(): Promise<void> {
    const previous = opened
    opened = null
    const design = await previous?.design
    if (design && typeof design !== 'string') await design.dispose()
  }

  watch([target, shownName], ([current, name]) => void draw(current, name), { immediate: true })
  onScopeDispose(() => {
    seq++
    void release()
    show({ phase: 'none' })
  })

  return { state, labels }
}
