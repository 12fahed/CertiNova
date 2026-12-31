import { describe, expect, it } from 'vitest'
import { systemFontSource } from './fonts.ts'
import type { Invoke } from './ipc.ts'

const font = {
  id: 3,
  family: 'Noto Sans',
  style: 'Bold',
  label: 'Noto Sans Bold',
  fromCollection: false,
}

describe('installed fonts', () => {
  it('lists once and reads a face as bytes', async () => {
    const calls: string[] = []
    const invoke: Invoke = async (command, args) => {
      calls.push(command)
      if (command === 'system_fonts') return [font]
      expect(args).toEqual({ id: 3 })
      return Uint8Array.of(0, 1, 0, 0).buffer
    }
    const source = systemFontSource(invoke)
    expect(await source.list()).toEqual([font])
    expect(await source.list()).toEqual([font])
    expect(await source.read(font)).toEqual(Uint8Array.of(0, 1, 0, 0))
    expect(calls).toEqual(['system_fonts', 'system_font_read'])
  })

  it('reports errors and lists again after a failure', async () => {
    let fail = true
    const invoke: Invoke = async () => {
      if (fail) throw { code: 'invalid', message: 'Unknown font' }
      return []
    }
    const source = systemFontSource(invoke)
    await expect(source.list()).rejects.toThrow('Unknown font')
    await expect(source.read(font)).rejects.toThrow('Unknown font')
    fail = false
    expect(await source.list()).toEqual([])
  })
})
