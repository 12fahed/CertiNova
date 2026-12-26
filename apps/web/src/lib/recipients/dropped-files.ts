import type { FolderFile } from './photo-files.ts'

/** What a drop of photos holds: a ZIP, or loose files and folders. */
export type DroppedPhotos =
  | { readonly kind: 'zip'; readonly file: File }
  | { readonly kind: 'files'; readonly files: FolderFile[] }
  | { readonly kind: 'none' }

const isZip = (file: File) => /\.zip$/i.test(file.name) || file.type === 'application/zip'

function fileOf(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject))
}

function readBatch(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject))
}

/** Every file under a dropped entry; folders are read in batches until empty. */
async function walk(entry: FileSystemEntry, out: FolderFile[], limit: number): Promise<void> {
  if (out.length > limit) return
  if (entry.isFile) {
    const file = await fileOf(entry as FileSystemFileEntry)
    const path = entry.fullPath.replace(/^\//, '')
    out.push({
      name: file.name,
      size: file.size,
      webkitRelativePath: path,
      arrayBuffer: () => file.arrayBuffer(),
    })
    return
  }
  if (!entry.isDirectory) return
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  for (;;) {
    const batch = await readBatch(reader)
    if (batch.length === 0) return
    for (const child of batch) await walk(child, out, limit)
  }
}

/**
 * Reads a drop: one ZIP file, or files and folders (through `webkitGetAsEntry` where the browser
 * has it). Stops collecting past `limit` files; the photo reader reports that as too many.
 */
export async function droppedPhotos(data: DataTransfer, limit = 20_001): Promise<DroppedPhotos> {
  const files = [...data.files]
  if (files.length === 1 && isZip(files[0]!)) return { kind: 'zip', file: files[0]! }
  const entries = [...data.items]
    .map((item) => (item.kind === 'file' ? item.webkitGetAsEntry?.() : null))
    .filter((entry): entry is FileSystemEntry => !!entry)
  if (entries.length > 0) {
    const out: FolderFile[] = []
    for (const entry of entries) await walk(entry, out, limit)
    return out.length > 0 ? { kind: 'files', files: out } : { kind: 'none' }
  }
  return files.length > 0 ? { kind: 'files', files } : { kind: 'none' }
}
