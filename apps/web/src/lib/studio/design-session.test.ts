import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesignDocument } from '@certinova/render'
import { addElementEdit } from '@/lib/design/add-elements.ts'
import { updateElement } from '@/lib/design/commands.ts'
import { blankDocument } from '@/lib/design/factories.ts'
import { paperSize } from '@/lib/design/paper.ts'
import { memoryDesignStore as memoryStore } from '@/test/design-store.ts'
import { createDesignSession } from './design-session.ts'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const page = paperSize('a4', 'landscape')

async function open(document: unknown = blankDocument(page)) {
  const store = memoryStore(document)
  const session = createDesignSession('d1', store, { autosaveDelay: 800 })
  await session.load()
  return { store, session }
}

const doc = (session: { document: { value: DesignDocument | null } }) => session.document.value!

describe('design session', () => {
  it('loads a valid design, frozen', async () => {
    const { session } = await open()
    expect(session.state.value).toEqual({ status: 'ready' })
    expect(session.design.value?.name).toBe('Participation')
    expect(Object.isFrozen(doc(session).elements[0])).toBe(true)
    expect(session.canUndo.value).toBe(false)
  })

  it('reports a missing design', async () => {
    const store = memoryStore(blankDocument(page))
    const session = createDesignSession('other', store)
    await session.load()
    expect(session.state.value.status).toBe('missing')
  })

  it('reports a document that fails the format check, with its path', async () => {
    const broken = { ...blankDocument(page), elements: [{ id: 'x' }] }
    const { session } = await open(broken)
    const state = session.state.value
    expect(state.status).toBe('invalid')
    if (state.status === 'invalid') expect(state.failure.path).toMatch(/^elements\[0\]/)
  })

  it('applies edits as new documents and undoes them', async () => {
    const { session } = await open()
    const before = doc(session)
    const edit = addElementEdit(before, 'text')
    expect(session.apply(edit.mutator, { label: edit.label }).ok).toBe(true)
    expect(doc(session).elements).toHaveLength(2)
    expect(before.elements).toHaveLength(1)
    expect(session.undoLabel.value).toBe('add Text')

    expect(session.undo()).toBe(true)
    expect(doc(session)).toBe(before)
    expect(session.redo()).toBe(true)
    expect(doc(session).elements).toHaveLength(2)
  })

  it('refuses an edit that makes the design invalid', async () => {
    const { session } = await open()
    const before = doc(session)
    const id = before.elements[0]!.id
    const result = session.apply(updateElement(id, { opacity: 2 }), { label: 'opacity' })
    expect(result.ok).toBe(false)
    expect(doc(session)).toBe(before)
    expect(session.canUndo.value).toBe(false)
  })

  it('coalesces typing into one undo step', async () => {
    const { session } = await open()
    const id = doc(session).elements[0]!.id
    for (const name of ['N', 'Na', 'Nam', 'Name']) {
      vi.advanceTimersByTime(100)
      session.apply(updateElement(id, { name }), { label: 'rename', coalesceKey: `name:${id}` })
    }
    session.seal()
    session.apply(updateElement(id, { x: 10 }), { label: 'move' })
    session.undo()
    expect(doc(session).elements[0]!.name).toBe('Name')
    session.undo()
    expect(doc(session).elements[0]!.name).toBe('Recipient name')
    expect(session.canUndo.value).toBe(false)
  })

  it('autosaves after a pause and reports the status', async () => {
    const { session, store } = await open()
    const edit = addElementEdit(doc(session), 'field')
    session.apply(edit.mutator, { label: edit.label })
    expect(session.saveStatus.value).toBe('pending')
    await vi.advanceTimersByTimeAsync(800)
    expect(session.saveStatus.value).toBe('saved')
    expect(store.writes).toBe(1)
    expect((store.design.document as unknown as DesignDocument).fields).toHaveLength(2)
  })

  it('shows a failed save and recovers on flush', async () => {
    const { session, store } = await open()
    store.fail = true
    session.apply(addElementEdit(doc(session), 'text').mutator, { label: 'add' })
    await expect(session.flush()).resolves.toBe(false)
    expect(session.saveStatus.value).toBe('error')
    store.fail = false
    await expect(session.flush()).resolves.toBe(true)
    expect(session.saveStatus.value).toBe('saved')
  })

  it('saves pending changes before a version', async () => {
    const { session, store } = await open()
    session.apply(addElementEdit(doc(session), 'text').mutator, { label: 'add' })
    const version = await session.saveVersion('  Approved  ')
    expect(store.writes).toBe(1)
    expect(version.label).toBe('Approved')
    expect(session.latestVersion.value?.number).toBe(1)
  })

  it('restores a version as one undoable step without writing it again', async () => {
    const { session, store } = await open()
    const original = doc(session)
    await session.saveVersion()
    session.apply(addElementEdit(original, 'text').mutator, { label: 'add' })
    const edited = doc(session)
    await session.restoreVersion(session.versions.value[0]!)

    expect(doc(session).elements).toHaveLength(1)
    expect(session.versions.value.map((v) => v.reason)).toEqual(['restore', 'manual'])
    const writes = store.writes
    await vi.runAllTimersAsync()
    expect(store.writes).toBe(writes)
    expect(session.saveStatus.value).toBe('saved')

    session.undo()
    expect(doc(session)).toBe(edited)
    await session.flush()
    expect((store.design.document as unknown as DesignDocument).elements).toHaveLength(2)
  })

  it('opens a broken design again by restoring a version', async () => {
    const { session, store } = await open()
    await session.saveVersion('good')
    store.design.document = { broken: true }
    await session.load()
    expect(session.state.value.status).toBe('invalid')
    await session.restoreVersion(session.versions.value[0]!)
    expect(session.state.value.status).toBe('ready')
    expect(doc(session).elements).toHaveLength(1)
  })

  it('starts over on a blank page and keeps the broken one as a version', async () => {
    const { session, store } = await open({ broken: true })
    await session.replaceInvalid(blankDocument(page))
    expect(session.state.value.status).toBe('ready')
    expect(session.versions.value[0]?.label).toBe('Before starting over')
    expect((store.design.document as unknown as DesignDocument).format).toBe('certinova.design')
  })

  it('refuses edits until loaded', () => {
    const session = createDesignSession('d1', memoryStore(blankDocument(page)))
    expect(session.apply((d) => d, { label: 'x' })).toEqual({ ok: false, code: 'not-ready' })
  })
})
