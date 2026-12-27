import { DirectoryError, ErrorCode, LIMITS, type TeamApi } from '@certinova/directory-client'
import { computeDesignHash } from '@certinova/record'
import type { DesignDocument } from '@certinova/render'
import {
  buildSnapshot,
  snapshotAssetKeys,
  type SnapshotAssetReader,
} from '@certinova/render/snapshot'
import { directoryMessage } from './directory-errors.ts'
import { toHex } from './hex.ts'

export type PublishProblemCode =
  'fonts_not_confirmed' | 'asset_missing' | 'too_large' | 'limit' | 'hash_mismatch' | 'directory'

/** Publishing failed. `withoutImage`: the batch can still be issued without the image. */
export class PublishProblem extends Error {
  override readonly name = 'PublishProblem'
  readonly code: PublishProblemCode
  readonly withoutImage: boolean

  constructor(code: PublishProblemCode, message: string, withoutImage = true) {
    super(message)
    this.code = code
    this.withoutImage = withoutImage
  }
}

/** True when the visible design uses uploaded fonts, which need the sharing tick. */
export function usesUploadedFonts(design: DesignDocument): boolean {
  return snapshotAssetKeys(design).fonts.length > 0
}

export interface PublishInput {
  readonly design: DesignDocument
  readonly read: SnapshotAssetReader
  /** The person ticked "I may share these fonts". Not needed without uploaded fonts. */
  readonly fontsShared: boolean
  readonly designs: Pick<TeamApi['designs'], 'publish'>
}

/**
 * Builds the design snapshot, publishes it and returns the record's `d`: the local
 * `SHA-256(bytes)[0..16]`, checked against the hash the directory answered.
 */
export async function publishDesign(input: PublishInput): Promise<Uint8Array> {
  if (usesUploadedFonts(input.design) && !input.fontsShared) {
    throw new PublishProblem(
      'fonts_not_confirmed',
      'This design uses uploaded fonts. Confirm that they may be shared on the verify page, or turn the image off.',
      false,
    )
  }
  let bytes: Uint8Array
  try {
    bytes = await buildSnapshot(input.design, input.read)
  } catch (error) {
    const missing = (error as { code?: unknown }).code === 'asset_missing'
    throw new PublishProblem(
      missing ? 'asset_missing' : 'directory',
      missing
        ? 'An image or font of this design is missing on this device, so the image can’t be published.'
        : 'The design could not be prepared for the verify page.',
    )
  }
  if (bytes.length > LIMITS.designBytes) throw tooLarge()
  const hash = computeDesignHash(bytes)
  let published
  try {
    // The licence flag is always sent: bundled fonts are OFL, uploaded ones were ticked above.
    published = await input.designs.publish(bytes, { fontLicence: true })
  } catch (error) {
    if (error instanceof DirectoryError && error.code === ErrorCode.DesignTooLarge) throw tooLarge()
    if (error instanceof DirectoryError && error.code === ErrorCode.DesignLimit) {
      throw new PublishProblem('limit', directoryMessage(error))
    }
    throw new PublishProblem('directory', directoryMessage(error))
  }
  if (published.hash !== toHex(hash)) {
    throw new PublishProblem(
      'hash_mismatch',
      'The directory stored a different design than this device sent. Try again.',
    )
  }
  return hash
}

function tooLarge(): PublishProblem {
  return new PublishProblem(
    'too_large',
    'The design with its images and fonts is over 10 MB, too large to show on the verify page.',
  )
}
