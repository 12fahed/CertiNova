import { describe, expect, it } from 'vitest'
import { createHistory } from './history.ts'

function clock(start = 0) {
  let now = start
  return { now: () => now, tick: (ms: number) => (now += ms) }
}

describe('createHistory', () => {
  it('undoes and redoes in order', () => {
    const history = createHistory('a')
    history.push('b', { label: 'b' })
    history.push('c', { label: 'c' })
    expect(history.undo()).toBe('b')
    expect(history.undo()).toBe('a')
    expect(history.undo()).toBeUndefined()
    expect(history.present).toBe('a')
    expect(history.redo()).toBe('b')
    expect(history.redo()).toBe('c')
    expect(history.redo()).toBeUndefined()
  })

  it('labels the step undo and redo would take', () => {
    const history = createHistory(0)
    expect(history.undoLabel).toBeNull()
    history.push(1, { label: 'add text' })
    expect(history.undoLabel).toBe('add text')
    history.undo()
    expect(history.undoLabel).toBeNull()
    expect(history.redoLabel).toBe('add text')
  })

  it('drops the redo branch after a new edit', () => {
    const history = createHistory(0)
    history.push(1, { label: 'one' })
    history.undo()
    history.push(2, { label: 'two' })
    expect(history.canRedo).toBe(false)
    expect(history.undo()).toBe(0)
  })

  it('keeps the last 100 steps', () => {
    const history = createHistory(0)
    for (let i = 1; i <= 150; i++) history.push(i, { label: `${i}` })
    expect(history.depth).toBe(100)
    let last: number | undefined
    for (let step = history.undo(); step !== undefined; step = history.undo()) last = step
    expect(last).toBe(50)
  })

  it('merges edits with the same coalesce key into one step', () => {
    const time = clock()
    const history = createHistory('', { now: time.now })
    for (const text of ['H', 'He', 'Hel', 'Hell', 'Hello']) {
      time.tick(100)
      history.push(text, { label: 'edit text', coalesceKey: 'text:e1' })
    }
    expect(history.depth).toBe(1)
    expect(history.undo()).toBe('')
    expect(history.redo()).toBe('Hello')
  })

  it('starts a new step after a pause, another key, seal or undo', () => {
    const time = clock()
    const history = createHistory(0, { now: time.now, coalesceMs: 1000 })
    history.push(1, { label: 'move', coalesceKey: 'move:a' })
    time.tick(2000)
    history.push(2, { label: 'move', coalesceKey: 'move:a' })
    expect(history.depth).toBe(2)

    history.push(3, { label: 'move', coalesceKey: 'move:b' })
    expect(history.depth).toBe(3)

    history.seal()
    history.push(4, { label: 'move', coalesceKey: 'move:b' })
    expect(history.depth).toBe(4)

    history.undo()
    history.push(5, { label: 'move', coalesceKey: 'move:b' })
    expect(history.depth).toBe(4)
    expect(history.undo()).toBe(3)
  })

  it('never merges into the loaded state', () => {
    const history = createHistory('start')
    history.push('a', { label: 'type', coalesceKey: 'k' })
    expect(history.undo()).toBe('start')
    history.push('b', { label: 'type', coalesceKey: 'k' })
    expect(history.canUndo).toBe(true)
  })

  it('forgets everything on reset', () => {
    const history = createHistory(0)
    history.push(1, { label: 'one' })
    history.reset(9)
    expect(history.present).toBe(9)
    expect(history.canUndo).toBe(false)
    expect(history.canRedo).toBe(false)
  })
})
