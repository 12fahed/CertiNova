// Design format v1. See ../../FORMAT.md.

export interface DesignDocument {
  format: 'certinova.design'
  v: 1
  page: Page
  fields: Field[]
  elements: Element[]
}

export interface Page {
  width: number
  height: number
  background: Background
}

export type Background =
  | { kind: 'color'; color: string }
  | { kind: 'image'; asset: string; fit: 'cover' | 'contain' | 'stretch' }
  | { kind: 'pdf'; asset: string; page: number }

export interface Field {
  key: string
  label: string
  role?: 'name'
  sample?: string
}

export interface Base {
  id: string
  name: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  opacity: number
  locked: boolean
  hidden: boolean
  group?: string
}

export type Element = TextElement | QrElement | ImageElement | PhotoElement

export type TextAlign = 'left' | 'center' | 'right'
export type TextValign = 'top' | 'middle' | 'bottom'
export type TextFit = 'none' | 'shrink' | 'wrap' | 'wrap-shrink'
export type TextLang = 'en' | 'hi' | 'mr'

export interface TextElement extends Base {
  type: 'text'
  runs: Run[]
  style: TextStyle
  align: TextAlign
  valign: TextValign
  fit: TextFit
  minSize: number
  maxLines?: number
  lang: TextLang
}

export type SystemValue = 'short-id' | 'issue-date' | 'expiry-date'

export type TextRun = { text: string; style?: RunStyle }
export type FieldRun = { field: string; style?: RunStyle }
export type SystemRun = { system: SystemValue; format?: DateFormat; style?: RunStyle }
export type Run = TextRun | FieldRun | SystemRun

export type TextTransform = 'none' | 'upper' | 'lower' | 'title'

export interface TextStyle {
  font: FontRef
  size: number
  color: string
  lineHeight: number
  letterSpacing: number
  transform: TextTransform
}

export type RunStyle = Partial<Pick<TextStyle, 'color'>> & { font?: Partial<FontRef> }

export interface FontRef {
  family: string
  weight: number
  italic: boolean
}

export type DateFormat = 'd MMMM yyyy' | 'MMMM d, yyyy' | 'dd/MM/yyyy' | 'MM/dd/yyyy' | 'yyyy-MM-dd'

export interface QrElement extends Base {
  type: 'qr'
  kind: 'verify' | 'plain'
  runs?: Run[]
  dark: string
  light: string | null
}

export interface ImageElement extends Base {
  type: 'image'
  asset: string
  fit: 'contain' | 'cover' | 'stretch'
}

export interface PhotoElement extends Base {
  type: 'photo'
  field: string
  fit: 'contain' | 'cover'
  radius: number
}
