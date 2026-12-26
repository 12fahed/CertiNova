import { createResourceLoaders } from '../loaders.ts'
import { renderToCanvas } from '../png.ts'
import { prepareResources } from '../resources.ts'
import { SAMPLES, TEMPLATE_HASH, TEXT_BOX, templateScene } from './template.ts'

export interface TemplateWorkerRequest {
  readonly pdf: Uint8Array
  readonly standardFontDataUrl?: string
}

export interface TemplateWorkerResult {
  readonly hasDocument: boolean
  /** pdf.js sets `pdfjsWorker` when its worker code runs in this realm (no nested worker). */
  readonly inlineWorker: boolean
  readonly missing: readonly string[]
  readonly samples: Record<keyof typeof SAMPLES, number[]>
  readonly textInk: number
}

self.onmessage = async (event: MessageEvent<TemplateWorkerRequest>) => {
  const { pdf, standardFontDataUrl } = event.data
  const loaders = createResourceLoaders({
    asset: async (key) =>
      key === TEMPLATE_HASH ? { bytes: pdf, mime: 'application/pdf' } : undefined,
    pdf: standardFontDataUrl ? { standardFontDataUrl } : {},
  })
  const scene = templateScene()
  const resources = await prepareResources(scene, loaders, 2)
  const ctx = renderToCanvas(scene, resources, 2).getContext('2d')!
  const sample = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
  const text = ctx.getImageData(TEXT_BOX.x, TEXT_BOX.y, TEXT_BOX.width, TEXT_BOX.height).data
  let textInk = 0
  for (let i = 0; i < text.length; i += 4) if ((text[i] ?? 255) < 128) textInk++
  const result: TemplateWorkerResult = {
    hasDocument: typeof document !== 'undefined',
    inlineWorker: 'pdfjsWorker' in globalThis,
    missing: resources.missing,
    samples: {
      red: sample(...SAMPLES.red),
      blue: sample(...SAMPLES.blue),
      green: sample(...SAMPLES.green),
    },
    textInk,
  }
  await loaders.dispose()
  self.postMessage(result)
}
