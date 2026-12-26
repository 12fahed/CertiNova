import { photoFileKey } from '@certinova/storage'

const IMAGE_EXTENSION = /\.(png|jpe?g|webp|gif|heic|heif|bmp|tiff?)$/i

/** A file name without its extension, after `photoFileKey`. */
export function photoStem(fileName: string): string {
  const key = photoFileKey(fileName)
  const dot = key.lastIndexOf('.')
  return dot > 0 ? key.slice(0, dot) : key
}

export type PhotoLookup<T> =
  | { readonly kind: 'match'; readonly photo: T }
  | { readonly kind: 'ambiguous'; readonly photos: readonly T[] }
  | { readonly kind: 'none' }

export interface PhotoIndex<T> {
  lookup(value: string): PhotoLookup<T>
  /** For `checkRows`: a single photo matches. */
  has(value: string): boolean
}

function group<T>(photos: readonly T[], key: (photo: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const photo of photos) {
    const k = key(photo)
    const list = map.get(k)
    if (list) list.push(photo)
    else map.set(k, [photo])
  }
  return map
}

const result = <T>(list: readonly T[] | undefined): PhotoLookup<T> | null =>
  !list
    ? null
    : list.length === 1
      ? { kind: 'match', photo: list[0]! }
      : { kind: 'ambiguous', photos: list }

/**
 * Finds a row's photo by its photo-field value: the same file name (as storage keys it), else
 * the same name without extension, so "priya" or "priya.jpg" find "Priya.png".
 */
export function createPhotoIndex<T extends { readonly fileName: string }>(
  photos: readonly T[],
): PhotoIndex<T> {
  const exact = group(photos, (photo) => photoFileKey(photo.fileName))
  const stems = group(photos, (photo) => photoStem(photo.fileName))
  const lookup = (value: string): PhotoLookup<T> => {
    const key = photoFileKey(value)
    if (key === '') return { kind: 'none' }
    const stem = IMAGE_EXTENSION.test(key) ? photoStem(value) : key
    return result(exact.get(key)) ?? result(stems.get(stem)) ?? { kind: 'none' }
  }
  return { lookup, has: (value) => lookup(value).kind === 'match' }
}

export interface PhotoMatchReport<T> {
  /** The photo for each row, or null. */
  readonly byRow: readonly (T | null)[]
  readonly matched: number
  /** Rows with no single matching photo, empty values included. */
  readonly rowsWithoutPhoto: readonly number[]
  /** Photos no row uses. */
  readonly unmatchedFiles: readonly T[]
  /** Values that match more than one photo, with their rows. */
  readonly ambiguous: readonly {
    readonly value: string
    readonly rows: number[]
    readonly photos: readonly T[]
  }[]
}

/** P5.7: matches photos to rows by each row's photo file name. */
export function matchPhotos<T extends { readonly fileName: string }>(
  values: readonly string[],
  photos: readonly T[],
): PhotoMatchReport<T> {
  const index = createPhotoIndex(photos)
  const used = new Set<T>()
  const ambiguous = new Map<string, { value: string; rows: number[]; photos: readonly T[] }>()
  const rowsWithoutPhoto: number[] = []
  const byRow = values.map((value, row) => {
    const found = index.lookup(value)
    if (found.kind === 'match') {
      used.add(found.photo)
      return found.photo
    }
    rowsWithoutPhoto.push(row)
    if (found.kind === 'ambiguous') {
      const key = photoFileKey(value)
      const entry = ambiguous.get(key) ?? { value, rows: [], photos: found.photos }
      entry.rows.push(row)
      ambiguous.set(key, entry)
    }
    return null
  })
  return {
    byRow,
    matched: values.length - rowsWithoutPhoto.length,
    rowsWithoutPhoto,
    unmatchedFiles: photos.filter((photo) => !used.has(photo)),
    ambiguous: [...ambiguous.values()],
  }
}
