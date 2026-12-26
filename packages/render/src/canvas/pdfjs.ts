import type * as PdfJsModule from 'pdfjs-dist'

export type PdfJs = typeof PdfJsModule
export type PdfJsLoader = () => Promise<PdfJs>

/** Dynamic import, so pdf.js (about 1 MB) loads only for designs with a PDF template. */
export const importPdfJs: PdfJsLoader = () => import('pdfjs-dist')

/**
 * The worker script next to the pdf.js build. Vite resolves the bare specifier, emits the file as
 * an asset and rewrites this URL, in dev and in builds, for windows and workers alike.
 */
export function defaultPdfWorkerSrc(): URL {
  return new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)
}

export function hasDom(): boolean {
  return typeof document !== 'undefined'
}

interface CanvasAndContext {
  canvas: OffscreenCanvas | null
  context: OffscreenCanvasRenderingContext2D | null
}

/** pdf.js's default factory calls `document.createElement`; workers have no document. */
export class OffscreenCanvasFactory {
  create(width: number, height: number): CanvasAndContext {
    if (width <= 0 || height <= 0) throw new Error('Invalid canvas size')
    const canvas = new OffscreenCanvas(width, height)
    return { canvas, context: canvas.getContext('2d', { willReadFrequently: true }) }
  }

  reset(target: CanvasAndContext, width: number, height: number): void {
    if (!target.canvas) throw new Error('Canvas is not specified')
    if (width <= 0 || height <= 0) throw new Error('Invalid canvas size')
    target.canvas.width = width
    target.canvas.height = height
  }

  destroy(target: CanvasAndContext): void {
    if (!target.canvas) throw new Error('Canvas is not specified')
    target.canvas.width = 0
    target.canvas.height = 0
    target.canvas = null
    target.context = null
  }

  getNoAlphaContext(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D | null {
    return canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  }
}

/**
 * pdf.js builds SVG filters in the document for transfer functions and luminosity soft masks.
 * Without a document they are skipped, as pdf.js does in Node.
 */
export class NoFilterFactory {
  addFilter(): string {
    return 'none'
  }
  addHCMFilter(): string {
    return 'none'
  }
  addAlphaFilter(): string {
    return 'none'
  }
  addLuminosityFilter(): string {
    return 'none'
  }
  addKnockoutFilter(): string {
    return 'none'
  }
  addHighlightHCMFilter(): string {
    return 'none'
  }
  addSelectionHCMFilter(): string {
    return 'none'
  }
  addSelectionFilter(): string {
    return 'none'
  }
  createSelectionStyle(): null {
    return null
  }
  destroy(): void {}
}
