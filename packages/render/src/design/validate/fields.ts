import { RenderError, RenderErrorCode } from '../../errors.ts'
import { MAX_FIELDS, MAX_ID_LENGTH, MAX_LABEL_LENGTH, MAX_TEXT_CHARS } from '../limits.ts'
import type { Field } from '../types.ts'
import { ObjectReader, pathOf, readArray } from './reader.ts'

export function parseFields(value: unknown, path: string): Field[] {
  const keys = new Set<string>()
  let nameField: string | undefined
  return readArray(value, path, MAX_FIELDS).map((item, index) => {
    const at = pathOf(path, index)
    const field = parseField(item, at)
    if (keys.has(field.key)) {
      throw new RenderError(
        RenderErrorCode.DesignDuplicateFieldKey,
        `field key "${field.key}" is used twice`,
        at,
      )
    }
    keys.add(field.key)
    if (field.role === 'name') {
      if (nameField !== undefined) {
        throw new RenderError(
          RenderErrorCode.DesignMultipleNameFields,
          `fields "${nameField}" and "${field.key}" both have role "name"`,
          at,
        )
      }
      nameField = field.key
    }
    return field
  })
}

function parseField(value: unknown, path: string): Field {
  const field = ObjectReader.of(value, path, ['key', 'label', 'role', 'sample'])
  const role = field.optional('role', (key) => field.oneOf<'name'>(key, ['name']))
  const sample = field.optional('sample', (key) => field.string(key, { maxLength: MAX_TEXT_CHARS }))
  return {
    key: field.string('key', { minLength: 1, maxLength: MAX_ID_LENGTH }),
    label: field.string('label', { maxLength: MAX_LABEL_LENGTH }),
    ...(role !== undefined && { role }),
    ...(sample !== undefined && { sample }),
  }
}
