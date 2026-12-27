import { extractFromPdf } from '@certinova/record/pdf'
import { extractFromPng } from '@certinova/record/png'
import { fragmentFromLink, looksLikeVerifyLink } from './fragment.ts'

/** Larger files are refused before they are read. Certificates are far smaller. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024

export type UploadProblem =
  /** A PDF without the embedded link, e.g. saved again by another program. */
  | 'pdf_without_record'
  /** The PDF holds a damaged or conflicting embedded link. */
  | 'pdf_unreadable'
  /** An image with no QR code we could read. */
  | 'no_qr_code'
  /** A QR code, but not a CertiNova verify link. */
  | 'not_certinova'
  | 'unsupported'
  | 'too_large'

export type UploadResult =
  | { readonly ok: true; readonly fragment: string; readonly source: 'pdf' | 'png' | 'qr' }
  | { readonly ok: false; readonly problem: UploadProblem }

/** Reads QR codes in a picture. Returns every value found, possibly none. */
export type ImageQrDecoder = (image: Blob) => Promise<string[]>

export interface UploadDeps {
  /** Loaded only for pictures without an embedded link. */
  readonly decodeQr: () => Promise<ImageQrDecoder>
}

type Kind = 'pdf' | 'png' | 'image' | 'other'

/**
 * Finds the verify link in an uploaded file. PDF and PNG exports carry it inside the file;
 * other pictures (photos, screenshots, re-saved files) go through the QR decoder.
 */
export async function readUpload(file: Blob, deps: UploadDeps): Promise<UploadResult> {
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, problem: 'too_large' }
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = sniff(bytes, file.type)
  if (kind === 'pdf') {
    const found = extractFromPdf(bytes)
    if (found.ok) return fromLink(found.value, 'pdf')
    return {
      ok: false,
      problem: found.code === 'embed_not_found' ? 'pdf_without_record' : 'pdf_unreadable',
    }
  }
  if (kind === 'png') {
    const found = extractFromPng(bytes)
    // A PNG without the chunk (or a damaged one) may still show the QR code.
    if (found.ok && looksLikeVerifyLink(found.value)) return fromLink(found.value, 'png')
  }
  if (kind === 'other') return { ok: false, problem: 'unsupported' }
  const decode = await deps.decodeQr()
  const values = await decode(file).catch(() => [])
  if (values.length === 0) return { ok: false, problem: 'no_qr_code' }
  const link = values.find(looksLikeVerifyLink)
  return link ? fromLink(link, 'qr') : { ok: false, problem: 'not_certinova' }
}

function fromLink(link: string, source: 'pdf' | 'png' | 'qr'): UploadResult {
  const fragment = fragmentFromLink(link)
  return fragment ? { ok: true, fragment, source } : { ok: false, problem: 'not_certinova' }
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

function sniff(bytes: Uint8Array, type: string): Kind {
  if (PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) return 'png'
  // PDF readers accept the header anywhere in the first 1024 bytes.
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024))
  if (head.includes('%PDF-')) return 'pdf'
  if (type.startsWith('image/') || isKnownImage(bytes)) return 'image'
  return 'other'
}

function isKnownImage(bytes: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  return (
    (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
    ascii(0, 4) === 'GIF8' ||
    (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') ||
    ascii(0, 2) === 'BM' ||
    ascii(4, 8) === 'ftyp'
  )
}

/** Short, plain messages for upload problems. */
export const UPLOAD_MESSAGES: Readonly<Record<UploadProblem, string>> = {
  pdf_without_record:
    'This PDF doesn’t hold the verify link. It may have been saved again by another program. Scan the QR code with your camera, or upload a photo or screenshot of it.',
  pdf_unreadable:
    'The verify link in this PDF is damaged. Scan the QR code with your camera, or upload a photo or screenshot of it.',
  no_qr_code: 'No QR code found in this picture. Try a sharper photo with the whole code in view.',
  not_certinova: 'This QR code is not a CertiNova verify link.',
  unsupported: 'Upload a PDF or an image (PNG, JPEG or WebP) of the certificate.',
  too_large: 'This file is too large. Upload the certificate PDF or a picture of the QR code.',
}
