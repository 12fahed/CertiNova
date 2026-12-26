import type { Background, Element } from '@certinova/render'

/** What the element is, for the properties panel: "Text", "Field", "Verification QR"… */
export function elementTypeLabel(element: Element): string {
  switch (element.type) {
    case 'text': {
      const fields = element.runs.some((run) => 'field' in run)
      const system = element.runs.some((run) => 'system' in run)
      if (fields) return element.runs.length === 1 ? 'Field' : 'Text with fields'
      return system ? 'ID and date' : 'Text'
    }
    case 'qr':
      return element.kind === 'verify' ? 'Verification QR' : 'QR code'
    case 'image':
      return 'Image'
    case 'photo':
      return 'Photo'
  }
}

/** Short tag for the layers list. */
export function elementTag(element: Element): string {
  switch (element.type) {
    case 'text':
      return element.runs.some((run) => 'system' in run) ? '#' : 'T'
    case 'qr':
      return 'QR'
    case 'image':
      return 'IMG'
    case 'photo':
      return 'PH'
  }
}

/** A hint after the layer name: the field it shows, "mixed", "locked", "hidden". */
export function elementNote(element: Element): string {
  const notes: string[] = []
  if (element.type === 'text') {
    const fields = element.runs.filter((run) => 'field' in run)
    if (fields.length === 1 && element.runs.length === 1) notes.push(`{${fields[0]!.field}}`)
    else if (fields.length > 0) notes.push('mixed')
  }
  if (element.hidden) notes.push('hidden')
  if (element.locked) notes.push('locked')
  return notes.join(' · ')
}

export function backgroundLabel(background: Background): string {
  switch (background.kind) {
    case 'color':
      return background.color.toUpperCase() === '#FFFFFF' ? 'White page' : 'Coloured page'
    case 'image':
      return 'Image template'
    case 'pdf':
      return `PDF template, page ${background.page + 1}`
  }
}
