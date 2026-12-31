import type { Batch } from '@certinova/storage'
import {
  DEFAULT_FILE_NAME_PATTERN,
  type OutputFormat,
  type PngScale,
} from '@/lib/generate/index.ts'

export type FormatType = OutputFormat['type']

/** What the Issue screen lets people choose. */
export interface IssueOptions {
  readonly format: FormatType
  readonly pngScale: PngScale
  readonly fileNamePattern: string
  /** `yyyy-mm-dd`, or null for no end date. */
  readonly endDate: string | null
  /** Verifiable only: the verify page may show the certificate image. */
  readonly showImage: boolean
  /** Verifiable only: records carry a salted name hash instead of the name. */
  readonly hideNames: boolean
}

export const DEFAULT_ISSUE_OPTIONS: IssueOptions = {
  format: 'pdf-zip',
  pngScale: 2,
  fileNamePattern: DEFAULT_FILE_NAME_PATTERN,
  endDate: null,
  showImage: true,
  hideNames: false,
}

/** `folder`: one file per row straight into a folder (desktop). Ignored for a combined PDF. */
export function outputFormat(type: FormatType, scale: PngScale, folder = false): OutputFormat {
  const into = folder ? { folder: true } : {}
  if (type === 'png-zip') return { type, scale, ...into }
  return type === 'pdf-zip' ? { type, ...into } : { type }
}

export function fileExtension(type: FormatType): 'pdf' | 'png' {
  return type === 'png-zip' ? 'png' : 'pdf'
}

/** `yyyy-mm-dd` as a UTC date, which is how records count days. Null when it is not a date. */
export function parseDay(value: string | null | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) return null
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
  return Number.isNaN(date.getTime()) ? null : date
}

/** Today as a UTC date, from the local calendar day. */
export function today(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()))
}

/** How a batch was drawn, so "download again" gives the same files. Kept on the batch. */
export interface BatchOptions {
  readonly projectTitle: string
  readonly fileNamePattern: string
  /** Epoch ms (UTC midnight). */
  readonly issueDate: number
  readonly expiryDate: number | null
  /** The records hide the recipient's name. Missing on batches issued before the option. */
  readonly hideNames: boolean
}

/** The batch's options, or null when it has none or they are not valid. */
export function batchOptions(batch: Pick<Batch, 'options'>): BatchOptions | null {
  const value = batch.options
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { projectTitle, fileNamePattern, issueDate, expiryDate, hideNames } = value
  if (
    typeof projectTitle !== 'string' ||
    typeof fileNamePattern !== 'string' ||
    typeof issueDate !== 'number' ||
    (expiryDate !== null && typeof expiryDate !== 'number')
  ) {
    return null
  }
  return { projectTitle, fileNamePattern, issueDate, expiryDate, hideNames: hideNames === true }
}
