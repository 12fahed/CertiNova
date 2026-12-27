/** Reads QR codes from pictures and camera frames. */
export interface QrReader {
  /** `native`: the browser's BarcodeDetector. `zxing`: the bundled WebAssembly decoder. */
  readonly engine: 'native' | 'zxing'
  image(blob: Blob): Promise<string[]>
  frame(video: HTMLVideoElement): Promise<string[]>
}

interface DetectedBarcode {
  readonly rawValue: string
}

interface BarcodeDetectorInstance {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>
}

interface BarcodeDetectorClass {
  new (options: { formats: string[] }): BarcodeDetectorInstance
  getSupportedFormats(): Promise<string[]>
}

export interface QrReaderEnv {
  readonly BarcodeDetector?: BarcodeDetectorClass
  readonly loadZxing?: () => Promise<QrReader>
}

let shared: Promise<QrReader> | null = null

/** The native detector when it reads QR codes, else zxing-wasm, loaded on first use. */
export function getQrReader(env: QrReaderEnv = globalThis as QrReaderEnv): Promise<QrReader> {
  shared ??= createQrReader(env).catch((error: unknown) => {
    shared = null
    throw error
  })
  return shared
}

export async function createQrReader(env: QrReaderEnv): Promise<QrReader> {
  const Detector = env.BarcodeDetector
  if (Detector && (await supportsQr(Detector)))
    return nativeReader(new Detector({ formats: ['qr_code'] }))
  return (env.loadZxing ?? loadZxing)()
}

async function supportsQr(Detector: BarcodeDetectorClass): Promise<boolean> {
  try {
    return (await Detector.getSupportedFormats()).includes('qr_code')
  } catch {
    return false
  }
}

function nativeReader(detector: BarcodeDetectorInstance): QrReader {
  const values = async (source: ImageBitmapSource) =>
    (await detector.detect(source)).map((code) => code.rawValue).filter(Boolean)
  return {
    engine: 'native',
    async image(blob) {
      const bitmap = await createImageBitmap(blob)
      try {
        return await values(bitmap)
      } finally {
        bitmap.close()
      }
    },
    frame: (video) => values(video),
  }
}

async function loadZxing(): Promise<QrReader> {
  const { createZxingReader } = await import('./zxing.ts')
  return createZxingReader()
}
