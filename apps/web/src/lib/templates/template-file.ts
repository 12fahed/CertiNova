import { formatBytes } from '@/lib/format.ts'

/** P4.1: templates up to 10 MB (decimal, as `formatBytes` shows sizes). */
export const MAX_TEMPLATE_BYTES = 10_000_000

export type FileFormat = 'png' | 'jpeg' | 'webp' | 'pdf'

export const TEMPLATE_ACCEPT =
  'image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf'
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp'

export const MIME: Record<FileFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
}

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0): boolean =>
  signature.every((byte, i) => bytes[offset + i] === byte)

/** The format from the first bytes; the name and MIME type of a file can lie. */
export function sniffFormat(head: Uint8Array): FileFormat | null {
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (startsWith(head, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)) {
    return 'webp'
  }
  // A PDF header may follow a little junk; readers look in the first 1 KB.
  const text = new TextDecoder('latin1').decode(head.subarray(0, 1024))
  if (text.includes('%PDF-')) return 'pdf'
  return null
}

export type FileCheck =
  | { readonly ok: true; readonly format: FileFormat }
  | { readonly ok: false; readonly message: string }

export interface FileCheckOptions {
  readonly maxBytes?: number
  readonly formats?: readonly FileFormat[]
  readonly what?: string
}

const formatNames: Record<FileFormat, string> = {
  png: 'PNG',
  jpeg: 'JPEG',
  webp: 'WebP',
  pdf: 'PDF',
}

function listFormats(formats: readonly FileFormat[]): string {
  const names = formats.map((f) => formatNames[f])
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]!
}

/** Size and format checks before anything is decoded or stored. */
export function checkFile(
  file: { readonly name: string; readonly size: number },
  head: Uint8Array,
  options: FileCheckOptions = {},
): FileCheck {
  const maxBytes = options.maxBytes ?? MAX_TEMPLATE_BYTES
  const formats = options.formats ?? (['png', 'jpeg', 'webp', 'pdf'] as const)
  const what = options.what ?? 'Templates'
  if (file.size === 0) return { ok: false, message: `“${file.name}” is empty.` }
  if (file.size > maxBytes) {
    return {
      ok: false,
      message: `“${file.name}” is ${formatBytes(file.size)}. ${what} can be up to ${formatBytes(maxBytes)}.`,
    }
  }
  const format = sniffFormat(head)
  if (!format || !formats.includes(format)) {
    return { ok: false, message: `“${file.name}” is not a ${listFormats(formats)} file.` }
  }
  return { ok: true, format }
}
