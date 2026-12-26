import type { DesignDocument } from '../design/types.ts'
import type { FontResolver } from '../fonts/resolver.ts'
import type { FontProvider } from '../fonts/types.ts'
import type { RowValues, SystemValues } from '../runs/resolve.ts'
import type { Shaper } from '../shaping/types.ts'
import type { ReportCollector } from './report.ts'

export interface ImageInfo {
  /** Intrinsic size in pixels. */
  readonly width: number
  readonly height: number
}

export interface PhotoInfo extends ImageInfo {
  /** Key painters use to fetch the photo, usually its SHA-256. */
  readonly asset: string
}

export interface AssetResolver {
  /** Intrinsic size of an image asset, or undefined when the asset is missing. */
  imageSize(sha256: string): Promise<ImageInfo | undefined>
  /** The photo for a row value (a file name) of a photo field, or undefined when there is none. */
  photo?(value: string, field: string): Promise<PhotoInfo | undefined>
}

export interface LayoutServices {
  readonly shaper: Shaper
  readonly fonts: FontProvider
  readonly assets: AssetResolver
}

export interface LayoutRequest {
  /** A design that passed parseDesign. */
  readonly design: DesignDocument
  readonly row: RowValues
  readonly system: SystemValues
  /** Studio preview and test exports: verify QR codes draw SAMPLE_VERIFY_URL. */
  readonly sample?: boolean
  /** The signed record URL for verify QR codes. Required unless `sample`. */
  readonly verifyUrl?: string
  /** Add glyph outlines to the scene, for painters without HarfBuzz such as the canvas. */
  readonly outlines?: boolean
}

/** Shared by element layouts during one request. */
export interface LayoutContext {
  readonly request: LayoutRequest
  readonly services: LayoutServices
  readonly resolver: FontResolver
  readonly report: ReportCollector
}
