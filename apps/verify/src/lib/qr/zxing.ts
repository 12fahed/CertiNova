import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader'
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'
import type { QrReader } from './reader.ts'

const OPTIONS: ReaderOptions = { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 4 }

/** The zxing-wasm fallback. The .wasm is served from this site, never a CDN. */
export function createZxingReader(): QrReader {
  prepareZXingModule({ overrides: { locateFile: () => wasmUrl } })
  let canvas: OffscreenCanvas | null = null

  const read = async (input: Blob | ImageData) =>
    (await readBarcodes(input, OPTIONS)).filter((code) => code.isValid).map((code) => code.text)

  return {
    engine: 'zxing',
    image: (blob) => read(blob),
    async frame(video) {
      const { videoWidth: width, videoHeight: height } = video
      if (width === 0 || height === 0) return []
      if (!canvas || canvas.width !== width || canvas.height !== height) {
        canvas = new OffscreenCanvas(width, height)
      }
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) return []
      context.drawImage(video, 0, 0, width, height)
      return read(context.getImageData(0, 0, width, height))
    },
  }
}
