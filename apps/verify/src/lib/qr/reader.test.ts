import { describe, expect, it, vi } from 'vitest'
import { createQrReader, type QrReader } from './reader.ts'

const zxing: QrReader = { engine: 'zxing', image: async () => [], frame: async () => [] }

function detector(formats: string[] | Error) {
  return class {
    static getSupportedFormats = async () => {
      if (formats instanceof Error) throw formats
      return formats
    }
    constructor(readonly options: { formats: string[] }) {}
    detect = async () => [{ rawValue: 'value' }]
  }
}

describe('createQrReader', () => {
  it('uses the native detector when it reads QR codes', async () => {
    const loadZxing = vi.fn(async () => zxing)
    const reader = await createQrReader({
      BarcodeDetector: detector(['ean_13', 'qr_code']),
      loadZxing,
    })
    expect(reader.engine).toBe('native')
    expect(await reader.frame({} as HTMLVideoElement)).toEqual(['value'])
    expect(loadZxing).not.toHaveBeenCalled()
  })

  it('falls back to zxing without a QR-capable detector', async () => {
    const loadZxing = vi.fn(async () => zxing)
    expect((await createQrReader({ loadZxing })).engine).toBe('zxing')
    expect(
      (await createQrReader({ BarcodeDetector: detector(['ean_13']), loadZxing })).engine,
    ).toBe('zxing')
    expect(
      (await createQrReader({ BarcodeDetector: detector(new Error('no')), loadZxing })).engine,
    ).toBe('zxing')
    expect(loadZxing).toHaveBeenCalledTimes(3)
  })
})
