import type { DesignDocument } from '@certinova/render'
import type { AssetKind } from '@certinova/storage'

/** A file a starter design references by SHA-256, such as its PDF template. */
export interface StarterAsset {
  readonly kind: AssetKind
  readonly name: string
  readonly mime: string
  readonly bytes: Uint8Array
}

export interface StarterOption {
  readonly id: string
  readonly name: string
  readonly description: string
  /** Short extra line, e.g. "A4 landscape". */
  readonly detail?: string
  /** The files the design needs. Loaded only when the starter is shown or picked. */
  assets(): Promise<readonly StarterAsset[]>
  /** The document, given the SHA-256 of each asset in the order `assets()` returned them. */
  createDocument(hashes: readonly string[]): DesignDocument
}

/** Where the new-design dialog finds starter designs (P4.7). */
export interface StarterSource {
  list(): Promise<readonly StarterOption[]>
}

export const emptyStarterSource: StarterSource = { list: async () => [] }

export function staticStarterSource(options: readonly StarterOption[]): StarterSource {
  return { list: async () => options }
}

/** Lower-case hex SHA-256, the key storage gives the same bytes. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
