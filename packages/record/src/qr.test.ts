import jsQR from 'jsqr'
import QRCode from 'qrcode'
import { describe, expect, it } from 'vitest'
import { signRecord } from './sign.ts'
import { sampleRecord, signer } from './test-fixtures.ts'
import { buildVerifyUrl, parseVerifyUrl } from './url.ts'

// Rasterises a QR matrix to RGBA with a 4-module quiet zone.
function rasterise(text: string, scale = 4) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' })
  const quiet = 4
  const size = (modules.size + quiet * 2) * scale
  const data = new Uint8ClampedArray(size * size * 4).fill(255)
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (!modules.get(y, x)) continue
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const offset = (((y + quiet) * scale + dy) * size + (x + quiet) * scale + dx) * 4
          data.fill(0, offset, offset + 3)
        }
      }
    }
  }
  return { data, size }
}

describe('QR round trip', () => {
  it('encodes a typical verify URL at level M and decodes it back unchanged', async () => {
    const record = sampleRecord({ fields: { course: 'Data Science', grade: 'A+', hours: '40' } })
    const url = buildVerifyUrl('https://verify.example', await signRecord(record, signer))
    const { data, size } = rasterise(url)
    const decoded = jsQR(data, size, size)
    expect(decoded?.data).toBe(url)
    expect(parseVerifyUrl(decoded?.data ?? '').ok).toBe(true)
  })
})
