export type FontCategory = 'serif' | 'sans' | 'script' | 'display'

/** ISO 15924 script codes, lower case, as used by the render engine. */
export type FontScript = 'latn' | 'deva'

export interface WeightRange {
  readonly min: number
  readonly max: number
}

export interface BundledFontFile {
  /** Path below `files/`, for example `inter/inter.ttf`. */
  readonly path: string
  /** Size in bytes, for download estimates. */
  readonly bytes: number
  readonly weight: WeightRange
  readonly italic: boolean
  /** True when the file has a `wght` axis and covers `weight` continuously. */
  readonly variable: boolean
}

export interface BundledFamily {
  /** Stable ID, used in designs as `bundled:<id>`. */
  readonly id: string
  readonly name: string
  readonly category: FontCategory
  readonly scripts: readonly FontScript[]
  readonly files: readonly BundledFontFile[]
  readonly license: 'OFL-1.1'
  /** Path of the licence text below `files/`. */
  readonly licenseFile: string
}

export interface FontRequest {
  /** Bundled family ID, without the `bundled:` prefix. */
  readonly family: string
  readonly weight: number
  readonly italic: boolean
}

/** The file chosen for a request and the instance to draw from it. */
export interface FontMatch {
  readonly family: BundledFamily
  readonly file: BundledFontFile
  /** Weight to apply: the request clamped to the file's range. */
  readonly weight: number
  /** False when the request asked for italic and the family has no italic file. */
  readonly italicMatched: boolean
}

export interface LoadedFont extends FontMatch {
  /** Unique per file: `bundled:<path>`. */
  readonly key: string
  readonly data: Uint8Array
}

/** Reads the bytes of one bundled file. */
export type FontFileReader = (file: BundledFontFile) => Promise<Uint8Array>

/** Loads bundled fonts on request. Nothing is read until `load` is called. */
export interface FontSource {
  /** Resolves to undefined when the family is not bundled. */
  load(request: FontRequest): Promise<LoadedFont | undefined>
}
