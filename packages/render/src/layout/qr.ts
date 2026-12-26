import QRCode from 'qrcode'
import { RenderError, RenderErrorCode } from '../errors.ts'

/** Modules of light margin around the code, inside the element box. */
export const QR_QUIET_ZONE = 4

/**
 * A signed-format URL from the record test vectors (origin verify.example), so sample codes
 * have the density of a real one and never point at a live site.
 */
export const SAMPLE_VERIFY_URL =
  'https://verify.example/#pmFrSEUSdfIpnFE0YW5sQWRhIExvdmVsYWNlYXB4GUludHJvZHVjdGlvbiB0byBDb21wdXRpbmdhdBlRNGF2AWJpZFCst9FCQ-rOvEu2QSNLCiI7.jPxdj8WYW1NXxVUa0hpbyUiQ7jNgsNqrcDhaJLjBL6MJOuCQI5CBYYxpqnQwDcmdl9Ex0Bp_IYjmXJPNv1V9Ag'

/** QR module rows at error correction level M; `'1'` is dark. */
export function qrMatrix(text: string): string[] {
  let modules: { size: number; get(row: number, col: number): number | boolean }
  try {
    modules = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules
  } catch (error) {
    throw new RenderError(
      RenderErrorCode.QrDataTooLong,
      `cannot encode ${text.length} characters in a QR code: ${(error as Error).message}`,
    )
  }
  const rows: string[] = []
  for (let row = 0; row < modules.size; row++) {
    let line = ''
    for (let col = 0; col < modules.size; col++) line += modules.get(row, col) ? '1' : '0'
    rows.push(line)
  }
  return rows
}
