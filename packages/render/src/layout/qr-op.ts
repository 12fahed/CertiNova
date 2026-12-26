import type { QrElement } from '../design/types.ts'
import { RenderError, RenderErrorCode } from '../errors.ts'
import { resolveRunsText } from '../runs/resolve.ts'
import { round } from '../scene/round.ts'
import type { QrOp } from '../scene/types.ts'
import { rotationAround, roundRect } from './geometry.ts'
import { QR_QUIET_ZONE, SAMPLE_VERIFY_URL, qrMatrix } from './qr.ts'
import type { LayoutContext } from './types.ts'

export function layoutQrOp(element: QrElement, context: LayoutContext): QrOp | undefined {
  const payload = qrPayload(element, context)
  if (payload === '') return undefined
  const matrix = qrMatrix(payload)
  const moduleSize = element.width / (matrix.length + 2 * QR_QUIET_ZONE)
  return {
    kind: 'qr',
    id: element.id,
    transform: rotationAround(element, element.rotation),
    opacity: element.opacity,
    box: roundRect(element),
    dark: element.dark,
    light: element.light,
    x: round(element.x + QR_QUIET_ZONE * moduleSize),
    y: round(element.y + QR_QUIET_ZONE * moduleSize),
    moduleSize,
    matrix,
  }
}

function qrPayload(element: QrElement, context: LayoutContext): string {
  const { request } = context
  if (element.kind === 'plain') {
    return resolveRunsText(element.runs ?? [], request.row, request.system)
  }
  if (request.sample) return SAMPLE_VERIFY_URL
  if (!request.verifyUrl) {
    throw new RenderError(
      RenderErrorCode.VerifyUrlMissing,
      `element ${element.id} needs the signed record URL`,
    )
  }
  return request.verifyUrl
}
