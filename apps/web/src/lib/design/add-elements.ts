import type { DesignDocument, Element, Field, SystemValue } from '@certinova/render'
import { addElements, type DocumentMutator } from './commands.ts'
import {
  createImage,
  createPhoto,
  createQr,
  createText,
  elementIds,
  newId,
  nextField,
  SANS,
  uniqueName,
} from './factories.ts'
import type { Point } from './geometry.ts'
import { SYSTEM_LABELS } from './runs.ts'
import { roundPt } from './units.ts'

export type AddKind =
  | 'text'
  | 'field'
  | 'qr-plain'
  | 'qr-verify'
  | 'id-date'
  | 'short-id'
  | 'issue-date'
  | 'expiry-date'
export type ImageRole = 'image' | 'signature'

export interface AddEdit {
  readonly mutator: DocumentMutator
  readonly label: string
  /** The new element, to select after adding. */
  readonly elementId: string
}

/**
 * Moves the element so its centre is at `at` (the middle of the view), kept on the page where it
 * fits.
 */
export function centreOn(element: Element, at: Point, page: DesignDocument['page']): Element {
  const clamp = (value: number, size: number, side: number) =>
    size >= side ? (side - size) / 2 : Math.min(Math.max(value, 0), side - size)
  return {
    ...element,
    x: roundPt(clamp(at.x - element.width / 2, element.width, page.width)),
    y: roundPt(clamp(at.y - element.height / 2, element.height, page.height)),
  }
}

function finish(
  doc: DesignDocument,
  element: Element,
  fields: readonly Field[] = [],
  at?: Point,
): AddEdit {
  const placed = at ? centreOn(element, at, doc.page) : element
  return {
    mutator: addElements([placed], fields),
    label: `add ${element.name}`,
    elementId: element.id,
  }
}

const SYSTEM_KINDS: Partial<Record<AddKind, SystemValue>> = {
  'short-id': 'short-id',
  'issue-date': 'issue-date',
  'expiry-date': 'expiry-date',
}

/** A sensible default element of each kind, placed on the page or centred on `at`. */
export function addElementEdit(doc: DesignDocument, kind: AddKind, at?: Point): AddEdit {
  const id = newId(elementIds(doc))
  const page = doc.page
  const system = SYSTEM_KINDS[kind]
  if (system) {
    const element = createText(page, id, {
      name: uniqueName(doc, SYSTEM_LABELS[system]),
      runs: [{ system }],
      family: SANS,
      scale: 0.025,
      widthFraction: 0.25,
      cy: 0.92,
    })
    return finish(doc, element, [], at)
  }
  switch (kind) {
    case 'field': {
      const field = nextField(doc)
      return addFieldEdit(doc, field, true, at)
    }
    case 'qr-plain':
      return finish(doc, createQr(page, id, 'plain', uniqueName(doc, 'QR code')), [], at)
    case 'qr-verify':
      return finish(doc, createQr(page, id, 'verify', uniqueName(doc, 'Verification QR')), [], at)
    case 'id-date': {
      const element = createText(page, id, {
        name: uniqueName(doc, 'ID and date'),
        runs: [
          { text: 'ID ' },
          { system: 'short-id' },
          { text: ' · Issued ' },
          { system: 'issue-date' },
        ],
        family: SANS,
        scale: 0.022,
        widthFraction: 0.4,
        cx: 0.5,
        cy: 0.92,
      })
      return finish(doc, element, [], at)
    }
    default: {
      const element = createText(page, id, {
        name: uniqueName(doc, 'Text'),
        runs: [{ text: 'Your text here' }],
        cy: 0.3,
        fit: 'wrap-shrink',
      })
      return finish(doc, element, [], at)
    }
  }
}

/** A text layer showing a field; `isNew` adds the field to the design too. */
export function addFieldEdit(
  doc: DesignDocument,
  field: Field,
  isNew: boolean,
  at?: Point,
): AddEdit {
  const element = createText(doc.page, newId(elementIds(doc)), {
    name: uniqueName(doc, field.label || field.key),
    runs: [{ field: field.key }],
    cy: 0.65,
  })
  return finish(doc, element, isNew ? [field] : [], at)
}

/** A photo box for a field that holds each row's photo file name. */
export function addPhotoEdit(
  doc: DesignDocument,
  field: Field,
  isNew: boolean,
  at?: Point,
): AddEdit {
  const element = createPhoto(doc.page, newId(elementIds(doc)), uniqueName(doc, 'Photo'), field.key)
  return finish(doc, element, isNew ? [field] : [], at)
}

/** An image or signature from an uploaded asset, in its own aspect ratio. */
export function addImageEdit(
  doc: DesignDocument,
  role: ImageRole,
  asset: string,
  pixels: { width: number; height: number },
  at?: Point,
): AddEdit {
  const id = newId(elementIds(doc))
  const signature = role === 'signature'
  const name = uniqueName(doc, signature ? 'Signature' : 'Image')
  const element = createImage(doc.page, id, name, asset, pixels, {
    widthFraction: signature ? 0.2 : 0.25,
    cx: signature ? 0.78 : 0.5,
    cy: signature ? 0.8 : 0.5,
  })
  return finish(doc, element, [], at)
}
