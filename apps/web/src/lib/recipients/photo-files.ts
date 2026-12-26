import { unzipSync } from 'fflate'
import { sniffFormat } from '@/lib/templates/template-file.ts'
import { ImportError } from './table.ts'

export interface PhotoLimits {
  readonly maxFileBytes: number
  readonly maxTotalBytes: number
  readonly maxEntries: number
}

/** Guards against zip bombs and huge folders. */
export const PHOTO_LIMITS: PhotoLimits = {
  maxFileBytes: 15_000_000,
  maxTotalBytes: 500_000_000,
  maxEntries: 20_000,
}

/** An image file from a ZIP or folder, not yet decoded. */
export interface PhotoFile {
  /** Path inside the ZIP or folder, for messages. */
  readonly path: string
  readonly bytes: Uint8Array
  readonly format: 'png' | 'jpeg' | 'webp'
}

export interface SkippedFile {
  readonly path: string
  readonly reason: 'too-large' | 'not-image' | 'unsupported'
}

export interface PhotoFiles {
  readonly files: PhotoFile[]
  readonly skipped: SkippedFile[]
}

/** Folders, macOS metadata, hidden files and Windows thumbnails are not photos. */
export function isIgnoredPath(path: string): boolean {
  if (path.endsWith('/') || path.endsWith('\\')) return true
  const parts = path.split(/[\\/]/).filter(Boolean)
  if (parts.some((part) => part === '__MACOSX' || part.startsWith('.'))) return true
  const name = (parts.at(-1) ?? '').toLowerCase()
  return name === '' || name === 'thumbs.db' || name === 'desktop.ini'
}

function classify(path: string, bytes: Uint8Array, out: PhotoFiles): void {
  const format = sniffFormat(bytes.subarray(0, 1024))
  if (format === null || format === 'pdf') out.skipped.push({ path, reason: 'not-image' })
  else out.files.push({ path, bytes, format })
}

const tooMany = (limits: PhotoLimits) =>
  new ImportError(
    'photos-too-many',
    `There are more than ${limits.maxEntries.toLocaleString('en-US')} files. Add photos in smaller batches.`,
  )
const tooLarge = () =>
  new ImportError(
    'photos-too-large',
    'The photos add up to more than 500 MB. Add them in smaller batches.',
  )

/**
 * P5.7: the images in a ZIP. Sizes are checked from the ZIP directory before anything is
 * unpacked, and fflate never writes past a file's declared size, so a bomb cannot grow.
 */
export function readPhotoZip(zip: Uint8Array, limits: PhotoLimits = PHOTO_LIMITS): PhotoFiles {
  const out: PhotoFiles = { files: [], skipped: [] }
  let entries = 0
  let total = 0
  let entriesOut: Record<string, Uint8Array>
  try {
    entriesOut = unzipSync(zip, {
      filter(file) {
        if (++entries > limits.maxEntries) throw tooMany(limits)
        if (isIgnoredPath(file.name)) return false
        if (file.compression !== 0 && file.compression !== 8) {
          out.skipped.push({ path: file.name, reason: 'unsupported' })
          return false
        }
        if (file.originalSize > limits.maxFileBytes) {
          out.skipped.push({ path: file.name, reason: 'too-large' })
          return false
        }
        total += file.originalSize
        if (total > limits.maxTotalBytes) throw tooLarge()
        return true
      },
    })
  } catch (error) {
    if (error instanceof ImportError) throw error
    throw new ImportError('photos-unreadable', 'The ZIP file could not be read. It may be damaged.')
  }
  for (const path of Object.keys(entriesOut).sort()) classify(path, entriesOut[path]!, out)
  return out
}

/** The part of `File` a folder pick gives, so tests can pass plain objects. */
export interface FolderFile {
  readonly name: string
  readonly size: number
  readonly webkitRelativePath?: string
  arrayBuffer(): Promise<ArrayBuffer>
}

/** P5.7: the images in a picked folder (or a multi-file pick), with the same limits as a ZIP. */
export async function readPhotoFolder(
  list: Iterable<FolderFile> | ArrayLike<FolderFile>,
  limits: PhotoLimits = PHOTO_LIMITS,
): Promise<PhotoFiles> {
  const files = Array.from(list)
  if (files.length > limits.maxEntries) throw tooMany(limits)
  const out: PhotoFiles = { files: [], skipped: [] }
  const wanted: { path: string; file: FolderFile }[] = []
  let total = 0
  for (const file of files) {
    const path = file.webkitRelativePath || file.name
    if (isIgnoredPath(path)) continue
    if (file.size > limits.maxFileBytes) {
      out.skipped.push({ path, reason: 'too-large' })
      continue
    }
    total += file.size
    if (total > limits.maxTotalBytes) throw tooLarge()
    wanted.push({ path, file })
  }
  wanted.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  for (const { path, file } of wanted) classify(path, new Uint8Array(await file.arrayBuffer()), out)
  return out
}
