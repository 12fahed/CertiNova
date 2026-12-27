/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import * as layout from './index.ts'
import * as record from '../record.ts'

const PAINTER_PACKAGES = ['pdf-lib', 'fontkit', 'pdfjs-dist']

/** Bare packages reachable from a file through value imports (type-only imports are skipped). */
function reachablePackages(entry: string): Set<string> {
  const seen = new Set<string>()
  const packages = new Set<string>()
  const visit = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(
      /^(?:import|export)\s+(?!type\b)[^'"]*?from\s+'([^']+)'/gm,
    )) {
      const specifier = match[1]!
      if (specifier.startsWith('.')) visit(resolve(dirname(file), specifier))
      else packages.add(specifier)
    }
  }
  visit(entry)
  return packages
}

describe('@certinova/render/layout', () => {
  it('exports the engine without the painters', () => {
    expect(typeof layout.createLayoutEngine).toBe('function')
    expect(typeof layout.loadHarfBuzzShaper).toBe('function')
    expect(typeof layout.recordInputs).toBe('function')
    const packages = reachablePackages(fileURLToPath(new URL('./index.ts', import.meta.url)))
    expect(packages.has('qrcode')).toBe(true)
    // The main entry does reach pdf-lib, so the walk finds it when it is there.
    const main = reachablePackages(fileURLToPath(new URL('../index.ts', import.meta.url)))
    expect(main.has('pdf-lib')).toBe(true)
    for (const name of PAINTER_PACKAGES) {
      expect(
        [...packages].some((p) => p === name || p.startsWith(`${name}/`)),
        name,
      ).toBe(false)
    }
  })

  it('gives the record inputs layout reports', () => {
    const design = {
      fields: [
        { key: 'name', label: 'Name', role: 'name' as const },
        { key: 'course', label: 'Course' },
        { key: 'photo', label: 'Photo' },
      ],
      elements: [{ type: 'photo', field: 'photo' }],
    } as unknown as Parameters<typeof layout.recordInputs>[0]
    expect(layout.recordInputs(design, { name: 'Ada', course: 'Math', photo: 'a.png' })).toEqual({
      name: 'Ada',
      fields: { course: 'Math' },
    })
  })
})

describe('@certinova/render/record', () => {
  it('re-exports the record package with the file helpers', () => {
    expect(typeof record.createRecord).toBe('function')
    expect(typeof record.embedInPng).toBe('function')
    expect(typeof record.extractFromPdf).toBe('function')
  })
})
