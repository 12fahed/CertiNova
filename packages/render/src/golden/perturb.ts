import type { Scene, SceneGlyph, TextOp } from '../scene/types.ts'

// Deliberate defects for proving the comparison fails on them.

/** Applies `edit` to the middle glyph of the first run of the first text op. */
export function editGlyph(scene: Scene, edit: (glyph: SceneGlyph) => SceneGlyph): Scene {
  const index = scene.ops.findIndex((op) => op.kind === 'text')
  const op = scene.ops[index] as TextOp | undefined
  const [run, ...rest] = op?.runs ?? []
  if (!op || !run) throw new Error('no text op')
  const middle = Math.floor(run.glyphs.length / 2)
  const glyphs = run.glyphs.map((glyph, i) => (i === middle ? edit(glyph) : glyph))
  const ops = scene.ops.with(index, { ...op, runs: [{ ...run, glyphs }, ...rest] })
  return { ...scene, ops }
}

/** The middle glyph of the first text run drawn as another glyph of the same run. */
export function swapGlyph(scene: Scene): Scene {
  const op = scene.ops.find((entry) => entry.kind === 'text')
  const glyphs = op?.kind === 'text' ? (op.runs[0]?.glyphs ?? []) : []
  const middle = glyphs[Math.floor(glyphs.length / 2)]
  const other = glyphs.find((glyph) => glyph.id !== middle?.id)
  if (!other) throw new Error('no other glyph')
  return editGlyph(scene, (glyph) => ({ ...glyph, id: other.id }))
}

export function dropOp(scene: Scene, id: string): Scene {
  if (!scene.ops.some((op) => op.id === id)) throw new Error(`no op ${id}`)
  return { ...scene, ops: scene.ops.filter((op) => op.id !== id) }
}
