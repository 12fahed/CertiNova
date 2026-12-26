import { MAX_FIELDS, MAX_ID_LENGTH, type DesignDocument, type Field } from '@certinova/render'
import { elementFields } from './clipboard.ts'
import type { DocumentMutator } from './commands.ts'

/** A field key from a label: "Course name" → "course_name". Unique among `taken`. */
export function fieldKeyFromLabel(label: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const slug =
    label
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, MAX_ID_LENGTH - 4) || 'field'
  if (!used.has(slug)) return slug
  for (let n = 2; ; n++) if (!used.has(`${slug}_${n}`)) return `${slug}_${n}`
}

export interface FieldUse {
  readonly elementId: string
  readonly name: string
}

/** Elements that show the field. */
export function fieldUsage(doc: DesignDocument, key: string): FieldUse[] {
  return doc.elements
    .filter((element) => elementFields(element).includes(key))
    .map((element) => ({ elementId: element.id, name: element.name || 'Unnamed' }))
}

export type FieldCheck = { readonly ok: true } | { readonly ok: false; readonly reason: string }

export function canAddField(doc: DesignDocument, label: string): FieldCheck {
  if (!label.trim()) return { ok: false, reason: 'Give the field a name.' }
  if (doc.fields.length >= MAX_FIELDS) {
    return { ok: false, reason: `A design can have up to ${MAX_FIELDS} fields.` }
  }
  return { ok: true }
}

/** A new field and the mutator that adds it. */
export function newField(doc: DesignDocument, label: string, sample?: string): Field {
  const trimmed = label.trim()
  const key = fieldKeyFromLabel(
    trimmed,
    doc.fields.map((f) => f.key),
  )
  return { key, label: trimmed, ...(sample ? { sample } : {}) }
}

export function addField(field: Field): DocumentMutator {
  return (doc) => ({ ...doc, fields: [...doc.fields, field] })
}

/** Label and sample changes. The key never changes: text runs and lists refer to it. */
export function updateField(
  key: string,
  patch: { label?: string; sample?: string },
): DocumentMutator {
  return (doc) => {
    const index = doc.fields.findIndex((f) => f.key === key)
    if (index < 0) return doc
    const current = doc.fields[index]!
    const next: Field = { ...current }
    if (patch.label !== undefined) next.label = patch.label
    if (patch.sample !== undefined) {
      if (patch.sample === '') delete next.sample
      else next.sample = patch.sample
    }
    const fields = [...doc.fields]
    fields[index] = next
    return { ...doc, fields }
  }
}

export function canDeleteField(doc: DesignDocument, key: string): FieldCheck {
  const uses = fieldUsage(doc, key)
  if (uses.length === 0) return { ok: true }
  const names = uses.map((u) => `“${u.name}”`).join(', ')
  return {
    ok: false,
    reason: `Used by ${names}. Remove it from ${uses.length > 1 ? 'those layers' : 'that layer'} first.`,
  }
}

/** Deletes an unused field. A field still in use is left alone. */
export function deleteField(key: string): DocumentMutator {
  return (doc) => {
    if (!canDeleteField(doc, key).ok) return doc
    return { ...doc, fields: doc.fields.filter((f) => f.key !== key) }
  }
}

/** Makes `key` the name field (one at most), or none with null. */
export function setNameField(key: string | null): DocumentMutator {
  return (doc) => ({
    ...doc,
    fields: doc.fields.map((field) => {
      const { role: _role, ...rest } = field
      return field.key === key ? { ...rest, role: 'name' as const } : rest
    }),
  })
}
