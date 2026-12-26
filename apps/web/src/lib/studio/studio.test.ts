import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { designEntryTarget, studioPath } from './design-entry.ts'
import { saveStatusLine } from './save-status.ts'
import { createSelection } from './selection.ts'
import { isTextEntry, studioCommand } from './shortcuts.ts'
import { createViewportController } from './viewport-controller.ts'
import {
  fitPage,
  MAX_ZOOM,
  MIN_ZOOM,
  nextZoomStop,
  paintTransform,
  ptToScreen,
  screenToPt,
  zoomAt,
} from './viewport.ts'

const key = (
  key: string,
  mods: Partial<Record<'ctrl' | 'meta' | 'shift' | 'alt', boolean>> = {},
) => ({
  key,
  ctrlKey: mods.ctrl ?? false,
  metaKey: mods.meta ?? false,
  shiftKey: mods.shift ?? false,
  altKey: mods.alt ?? false,
})

describe('design entry redirect', () => {
  const designs = [
    { id: 'old', updatedAt: 100 },
    { id: 'new', updatedAt: 300 },
    { id: 'mid', updatedAt: 200 },
  ]

  it('opens the most recently edited design', () => {
    expect(designEntryTarget('p1', designs)).toBe('/projects/p1/designs/new')
  })

  it('honours ?d= for an existing design only', () => {
    expect(designEntryTarget('p1', designs, 'old')).toBe(studioPath('p1', 'old'))
    expect(designEntryTarget('p1', designs, 'gone')).toBe(studioPath('p1', 'new'))
  })

  it('opens the new-design dialog when there are no designs', () => {
    expect(designEntryTarget('p1', [])).toEqual({ path: '/projects/p1', query: { new: 'design' } })
  })
})

describe('viewport', () => {
  const page = { width: 800, height: 600 }

  it('fits the page centred inside the padding', () => {
    const view = fitPage(page, { width: 1000, height: 800 }, 50)
    expect(view.zoom).toBeCloseTo(1.125)
    expect(view.panX).toBeCloseTo(50)
    expect(view.panY).toBeCloseTo(62.5)
  })

  it('maps pt to screen and back', () => {
    const view = { zoom: 2, panX: 10, panY: 20 }
    expect(ptToScreen(view, { x: 5, y: 5 })).toEqual({ x: 20, y: 30 })
    expect(screenToPt(view, { x: 20, y: 30 })).toEqual({ x: 5, y: 5 })
  })

  it('zooms around an anchor and clamps to 10–800%', () => {
    const view = zoomAt({ zoom: 1, panX: 0, panY: 0 }, 2, { x: 100, y: 100 })
    expect(screenToPt(view, { x: 100, y: 100 })).toEqual({ x: 100, y: 100 })
    expect(zoomAt(view, 50, { x: 0, y: 0 }).zoom).toBe(MAX_ZOOM)
    expect(zoomAt(view, 0.01, { x: 0, y: 0 }).zoom).toBe(MIN_ZOOM)
  })

  it('steps through zoom stops', () => {
    expect(nextZoomStop(1, 1)).toBe(1.25)
    expect(nextZoomStop(1, -1)).toBe(0.75)
    expect(nextZoomStop(0.9, 1)).toBe(1)
    expect(nextZoomStop(8, 1)).toBe(MAX_ZOOM)
    expect(nextZoomStop(0.1, -1)).toBe(MIN_ZOOM)
  })

  it('paints at zoom × devicePixelRatio', () => {
    expect(paintTransform({ zoom: 1.5, panX: 10, panY: 4 }, 2)).toEqual({
      scale: 3,
      view: [1, 0, 0, 1, 20, 8],
    })
  })

  it('refits on resize until the user zooms', async () => {
    let current = { width: 800, height: 600 }
    const viewport = createViewportController(() => current)
    viewport.setSize({ width: 1000, height: 800 })
    const fitted = viewport.state.value.zoom
    viewport.setSize({ width: 2000, height: 1600 })
    expect(viewport.state.value.zoom).toBeGreaterThan(fitted)
    viewport.zoomIn()
    expect(viewport.fitted.value).toBe(false)
    const zoom = viewport.state.value.zoom
    viewport.setSize({ width: 1000, height: 800 })
    expect(viewport.state.value.zoom).toBe(zoom)
    current = { width: 400, height: 300 }
    await nextTick()
    expect(viewport.state.value.zoom).toBe(zoom)
    viewport.fit()
    expect(viewport.fitted.value).toBe(true)
  })
})

describe('shortcuts', () => {
  it('maps Ctrl and Cmd keys to studio commands', () => {
    expect(studioCommand(key('z', { ctrl: true }))).toBe('undo')
    expect(studioCommand(key('Z', { meta: true, shift: true }))).toBe('redo')
    expect(studioCommand(key('y', { ctrl: true }))).toBe('redo')
    expect(studioCommand(key('=', { ctrl: true }))).toBe('zoom-in')
    expect(studioCommand(key('+', { meta: true, shift: true }))).toBe('zoom-in')
    expect(studioCommand(key('-', { ctrl: true }))).toBe('zoom-out')
    expect(studioCommand(key('0', { ctrl: true }))).toBe('zoom-fit')
  })

  it('ignores plain keys and Alt combinations', () => {
    expect(studioCommand(key('z'))).toBeNull()
    expect(studioCommand(key('z', { ctrl: true, alt: true }))).toBeNull()
  })

  it('leaves text fields their own undo', () => {
    const fake = (tagName: string, type = 'text') =>
      ({ tagName, type, isContentEditable: false, closest: () => null }) as unknown as EventTarget
    expect(isTextEntry(fake('INPUT'))).toBe(true)
    expect(isTextEntry(fake('TEXTAREA'))).toBe(true)
    expect(isTextEntry(fake('INPUT', 'checkbox'))).toBe(false)
    expect(isTextEntry(fake('BUTTON'))).toBe(false)
    expect(isTextEntry(null)).toBe(false)
  })
})

describe('selection', () => {
  it('selects, toggles and prunes', () => {
    const selection = createSelection()
    selection.select('a')
    selection.select('b', { additive: true })
    expect(selection.ids.value).toEqual(['a', 'b'])
    expect(selection.primary.value).toBe('b')
    selection.select('a', { additive: true })
    expect(selection.ids.value).toEqual(['b'])
    selection.set(['b', 'c'])
    selection.keepOnly(['c'])
    expect(selection.ids.value).toEqual(['c'])
    selection.clear()
    expect(selection.primary.value).toBeNull()
  })
})

describe('save status line', () => {
  it('shows the version and the save state', () => {
    expect(saveStatusLine('saved', { number: 4 })).toBe('version 4 · saved')
    expect(saveStatusLine('pending', null)).toBe('draft · saving…')
    expect(saveStatusLine('error', { number: 1 })).toBe('version 1 · not saved')
  })
})
