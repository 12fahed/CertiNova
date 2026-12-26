import type { FontRef, TextLang } from '../design/types.ts'
import type { SceneFontSource, SubstitutionReason } from '../fonts/types.ts'

// The display list. Plain data: JSON- and structured-clone-safe, so it can cross a worker
// boundary. Units are PDF points, origin top-left, y down, unless a field says otherwise.

export const SCENE_VERSION = 1

export interface Rect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** Affine matrix [a, b, c, d, e, f]: (x, y) → (a·x + c·y + e, b·x + d·y + f), y down. */
export type Matrix = readonly [number, number, number, number, number, number]

export interface SceneFont {
  readonly source: SceneFontSource
  /** Axis values to instance the face with, for example `{ wght: 600 }`. Empty: default instance. */
  readonly variations: Readonly<Record<string, number>>
  readonly unitsPerEm: number
  /** TrueType (`glyf`) outlines. False means CFF, which needs a different PDF font type. */
  readonly trueType: boolean
}

export interface SceneGlyph {
  /** Glyph ID in the font, after shaping. */
  readonly id: number
  /** Pen position of the glyph origin on the baseline, absolute, after alignment. */
  readonly x: number
  readonly y: number
  /** Index into `GlyphRun.clusters` of the text this glyph came from. */
  readonly c: number
}

export interface GlyphRun {
  /** Key into `Scene.fonts`. */
  readonly font: string
  /** Font size in pt: one em is `size` pt. */
  readonly size: number
  readonly color: string
  readonly lang: TextLang
  /** Absolute y of the line's baseline. A glyph's `y` differs from it only by a GPOS offset. */
  readonly baseline: number
  /** Source text of the run, in logical order. Equals `clusters.join('')`. */
  readonly text: string
  /** Source text per shaping cluster, in logical order. */
  readonly clusters: readonly string[]
  /** In drawing order. Several glyphs can share a cluster, and order can differ from text order. */
  readonly glyphs: readonly SceneGlyph[]
}

interface OpBase {
  /** Element ID. */
  readonly id: string
  /** Applied to every coordinate of the op. Identity when the element is not rotated. */
  readonly transform: Matrix
  /** Multiplies the alpha of each paint call of the op (not a group). */
  readonly opacity: number
}

export interface TextOp extends OpBase {
  readonly kind: 'text'
  readonly runs: readonly GlyphRun[]
}

export interface ImageOp extends OpBase {
  readonly kind: 'image'
  /** Asset key: the SHA-256 of an image, or the key the photo resolver returned. */
  readonly asset: string
  /** Part of the image to draw, in image pixels. */
  readonly src: Rect
  /** Where to draw it, in pt. */
  readonly dest: Rect
  /** Corner radius in pt of a clip on `dest`. 0: no clip. */
  readonly radius: number
}

export interface QrOp extends OpBase {
  readonly kind: 'qr'
  /** The element box. Fill it with `light` first unless `light` is null. */
  readonly box: Rect
  readonly dark: string
  readonly light: string | null
  /** Top-left of module (0, 0), inside the quiet zone. */
  readonly x: number
  readonly y: number
  readonly moduleSize: number
  /** Rows top to bottom; `'1'` is a dark module. */
  readonly matrix: readonly string[]
}

export type SceneOp = TextOp | ImageOp | QrOp

export type SceneBackground =
  | { readonly kind: 'color'; readonly color: string }
  | { readonly kind: 'image'; readonly asset: string; readonly src: Rect; readonly dest: Rect }
  /** Draw page `page` (from 0) of the PDF asset, its crop box scaled to `dest`. */
  | { readonly kind: 'pdf'; readonly asset: string; readonly page: number; readonly dest: Rect }

export interface Scene {
  readonly version: typeof SCENE_VERSION
  readonly width: number
  readonly height: number
  readonly background: SceneBackground
  /** In paint order, first at the bottom. */
  readonly ops: readonly SceneOp[]
  readonly fonts: Readonly<Record<string, SceneFont>>
  /**
   * Only with `outlines: true`: SVG path data per font key and glyph ID, in font units with y up.
   * Draw at (glyph.x, glyph.y) scaled by size / unitsPerEm and flipped vertically.
   */
  readonly outlines?: Readonly<Record<string, Readonly<Record<number, string>>>>
}

export interface OverflowReport {
  readonly elementId: string
  /** The size the text was drawn at, after any shrinking. */
  readonly size: number
}

export interface FallbackReport {
  readonly elementId: string
  /** Distinct characters, in first-seen order, whitespace left out. */
  readonly characters: string
  /** The family that drew them, or null when no font had them (drawn as .notdef). */
  readonly font: string | null
}

export interface SubstitutionReport {
  readonly elementId: string
  readonly requested: FontRef
  /** The family drawn instead, `bundled:<id>`. */
  readonly used: string
  readonly reason: SubstitutionReason
}

export interface MissingPhotoReport {
  readonly elementId: string
  readonly field: string
  /** The row value, usually a file name. Empty when the row has none. */
  readonly value: string
}

export interface MissingAssetReport {
  /** Null for the page background. */
  readonly elementId: string | null
  readonly asset: string
}

/** Values for packages/record: `name` becomes `n` (or `h` + `s`), `fields` becomes `f`. */
export interface RecordInputs {
  readonly name: string | null
  readonly fields: Readonly<Record<string, string>>
}

export interface LayoutReport {
  readonly overflows: readonly OverflowReport[]
  readonly fallbacks: readonly FallbackReport[]
  readonly substitutions: readonly SubstitutionReport[]
  readonly missingPhotos: readonly MissingPhotoReport[]
  readonly missingAssets: readonly MissingAssetReport[]
  readonly record: RecordInputs
}

export interface LayoutResult {
  readonly scene: Scene
  readonly report: LayoutReport
}
