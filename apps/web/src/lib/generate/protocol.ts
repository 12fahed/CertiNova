import type { DesignDocument, PhotoInfo, RowValues, Scene, SystemValues } from '@certinova/render'
import type { AssetData } from '@certinova/render/canvas'
import type { RowFailure } from './errors.ts'

export type { AssetData }

export type PainterKind = 'pdf' | 'png'

/** What every thread of a job shares. Sent once, when the thread starts. */
export interface ThreadContext {
  readonly design: DesignDocument
  readonly painter: PainterKind
  /** PNG: device px per pt. */
  readonly pngScale: number
  /** PDF document title. */
  readonly title: string
  /** Uploaded fonts, images and templates the design uses, by SHA-256. */
  readonly assets: Readonly<Record<string, AssetData>>
  readonly imageSizes: Readonly<Record<string, { readonly width: number; readonly height: number }>>
}

export interface RowTask {
  /** 0-based position in the job. */
  readonly index: number
  readonly values: RowValues
  readonly system: SystemValues
  /** Signed record URL: verify QR codes draw it and the file embeds it. */
  readonly verifyUrl?: string
  /** The photo for each photo-field value of the row. */
  readonly photos: Readonly<Record<string, PhotoInfo>>
}

export interface PageTask {
  readonly index: number
  readonly scene: Scene
}

export type RowResult<T> =
  | { readonly index: number; readonly value: T }
  | { readonly index: number; readonly failure: RowFailure }

export interface ThreadRequests {
  init: { readonly context: ThreadContext }
  /** Lays out and paints each row as its own file. */
  render: { readonly rows: readonly RowTask[]; readonly assets: Record<string, AssetData> }
  /** Lays out each row for a combined PDF. */
  layout: { readonly rows: readonly RowTask[] }
  /** Adds pages to a part of a combined PDF, in order. The first call starts the part. */
  'part-add': {
    readonly part: number
    readonly pages: readonly PageTask[]
    readonly assets: Record<string, AssetData>
  }
  /** Saves the part and forgets it. Null when no page was added. */
  'part-save': { readonly part: number }
}

export interface ThreadReplies {
  init: { readonly ready: true }
  render: { readonly files: RowResult<Uint8Array>[] }
  layout: { readonly scenes: RowResult<Scene>[] }
  'part-add': { readonly pages: RowResult<null>[] }
  'part-save': { readonly bytes: Uint8Array | null }
}

export type ThreadCommandType = keyof ThreadRequests

export type ThreadCommand<K extends ThreadCommandType = ThreadCommandType> = {
  [T in K]: { readonly type: T } & ThreadRequests[T]
}[K]

export type ThreadMessage = { readonly id: number; readonly command: ThreadCommand }

export type ThreadResponse =
  | { readonly id: number; readonly ok: true; readonly reply: ThreadReplies[ThreadCommandType] }
  | { readonly id: number; readonly ok: false; readonly message: string }

/** Commands that hold no state between calls, so another thread can run them again. */
export function isStateless(type: ThreadCommandType): boolean {
  return type === 'render' || type === 'layout'
}
