import { describe, expect, it } from 'vitest'
import type { Invoke } from './ipc.ts'
import { blobSaver, chooseFolder, chooseSaveSink, openSaveSink } from './outputs.ts'

const decoder = new TextDecoder()

/** The Rust file commands in memory (src-tauri/src/files.rs). */
function fakeFiles(options: { cancel?: boolean; existing?: string[] } = {}) {
  const files = new Map<string, Uint8Array>(
    (options.existing ?? []).map((n) => [n, new Uint8Array(1)]),
  )
  const parts = new Map<number, { name: string; chunks: Uint8Array[] }>()
  const created: string[] = []
  const calls: string[] = []
  let next = 0
  const invoke: Invoke = async (command, args) => {
    calls.push(command)
    const body = args instanceof Uint8Array ? args : null
    const view = body ? new DataView(body.buffer, body.byteOffset, body.byteLength) : null
    const named = args as Record<string, unknown>
    switch (command) {
      case 'save_file_begin':
        if (options.cancel) return null
        parts.set(++next, { name: named['name'] as string, chunks: [] })
        return { id: next, name: named['name'] }
      case 'save_file_write':
        parts.get(view!.getUint32(0, true))!.chunks.push(body!.slice(4))
        return null
      case 'save_file_finish': {
        const part = parts.get(named['id'] as number)!
        files.set(part.name, Uint8Array.from(part.chunks.flatMap((c) => [...c])))
        return null
      }
      case 'save_file_abort':
        parts.delete(named['id'] as number)
        return null
      case 'folder_pick':
        return options.cancel ? null : { id: 9, name: '/home/x/Out' }
      case 'folder_write': {
        const length = view!.getUint32(4, true)
        const name = decoder.decode(body!.subarray(8, 8 + length))
        if (files.has(name)) return false
        files.set(name, body!.slice(8 + length))
        created.push(name)
        return true
      }
      case 'folder_abort':
        for (const name of created) files.delete(name)
        return null
      case 'folder_finish':
        return null
    }
    throw { code: 'invalid', message: `unknown command ${command}` }
  }
  return { invoke, files, calls }
}

describe('save dialog output', () => {
  it('streams the chunks in order and finishes the file', async () => {
    const fake = fakeFiles()
    const sink = await chooseSaveSink(fake.invoke)({
      name: 'Hackathon.zip',
      mime: 'application/zip',
      extension: 'zip',
    })
    await Promise.all([sink!.write(Uint8Array.of(1, 2)), sink!.write(Uint8Array.of(3))])
    expect(await sink!.close()).toEqual({ kind: 'file', name: 'Hackathon.zip' })
    expect(fake.files.get('Hackathon.zip')).toEqual(Uint8Array.of(1, 2, 3))
  })

  it('answers null when the dialog is closed, and discards an aborted file', async () => {
    expect(await openSaveSink(fakeFiles({ cancel: true }).invoke, 'a.pdf')).toBeNull()
    const fake = fakeFiles()
    const sink = await openSaveSink(fake.invoke, 'a.pdf')
    await sink!.write(Uint8Array.of(1))
    await sink!.abort()
    expect(fake.files.size).toBe(0)
    expect(fake.calls).toContain('save_file_abort')
  })

  it('saves a blob in slices and says where', async () => {
    const fake = fakeFiles()
    const save = blobSaver(fake.invoke)
    expect(await save(new Blob(['backup']), 'work.certinova')).toBe('work.certinova')
    expect(decoder.decode(fake.files.get('work.certinova'))).toBe('backup')
    expect(await blobSaver(fakeFiles({ cancel: true }).invoke)(new Blob(['x']), 'a.csv')).toBeNull()
  })

  it('turns a command error into an Error with its message', async () => {
    const invoke: Invoke = async () => {
      throw { code: 'io', message: 'Disk full' }
    }
    await expect(openSaveSink(invoke, 'a.pdf')).rejects.toThrow('Disk full')
  })
})

describe('folder output', () => {
  it('never replaces a file and numbers the new one', async () => {
    const fake = fakeFiles({ existing: ['Ana.pdf'] })
    const sink = await chooseFolder(fake.invoke)('Hackathon')
    expect(await sink!.add('Ana.pdf', Uint8Array.of(7))).toBe('Ana (2).pdf')
    expect(await sink!.add('Ben.pdf', Uint8Array.of(8))).toBe('Ben.pdf')
    expect(await sink!.close()).toEqual({
      kind: 'folder',
      name: '/home/x/Out',
      files: 2,
      renamed: 1,
    })
    expect(fake.files.get('Ana.pdf')).toEqual(new Uint8Array(1))
    expect(fake.files.get('Ana (2).pdf')).toEqual(Uint8Array.of(7))
  })

  it('removes what it wrote when aborted, and answers null when the dialog is closed', async () => {
    const fake = fakeFiles({ existing: ['keep.pdf'] })
    const sink = await chooseFolder(fake.invoke)('Hackathon')
    await sink!.add('new.pdf', Uint8Array.of(1))
    await sink!.abort()
    expect([...fake.files.keys()]).toEqual(['keep.pdf'])
    expect(await chooseFolder(fakeFiles({ cancel: true }).invoke)('x')).toBeNull()
  })
})
