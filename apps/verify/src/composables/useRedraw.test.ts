// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { computeDesignHash } from '@certinova/record'
import type { PublishedDesign, RedrawRequest } from '@/lib/redraw/index.ts'
import { record } from '@/test/fixtures.ts'
import { useRedraw, type RedrawTarget } from './useRedraw.ts'

const snapshot = new TextEncoder().encode('CNSNAP' + 'x'.repeat(32))
const designHash = computeDesignHash(snapshot)

function setUp(bytes: Uint8Array | null = snapshot) {
  const draws: RedrawRequest[] = []
  const dispose = vi.fn(async () => {})
  const opened: PublishedDesign = {
    design: {} as PublishedDesign['design'],
    labels: { course: 'Course title' },
    draw: async (request) => {
      draws.push(request)
      return { blob: new Blob(['png']), width: 1600, height: 1131 }
    },
    dispose,
  }
  const openPublishedDesign = vi.fn(async () => opened)
  const design = vi.fn(async () => bytes)
  const target = shallowRef<RedrawTarget | null>(null)
  const name = shallowRef<string | null>(null)
  const scope = effectScope()
  const redraw = scope.run(() =>
    useRedraw(
      {
        directory: { design, report: async () => ({ id: 'r' }) },
        loadRedraw: async () => ({ openPublishedDesign }),
      },
      target,
      name,
    ),
  )!
  return { redraw, target, name, draws, design, openPublishedDesign, dispose, scope }
}

describe('useRedraw', () => {
  it('draws once a signed record with a design hash shows', async () => {
    const { redraw, target, draws, design } = setUp()
    expect(redraw.state.value).toEqual({ phase: 'none' })
    target.value = { record: record({ designHash }), url: 'https://verify.example/#a.b' }
    await nextTick()
    expect(redraw.state.value.phase).toBe('loading')
    await flushPromises()
    expect(redraw.state.value).toMatchObject({ phase: 'ready', width: 1600, height: 1131 })
    expect(redraw.labels.value).toEqual({ course: 'Course title' })
    expect(draws[0]).toMatchObject({ url: 'https://verify.example/#a.b', shownName: null })
    expect(design).toHaveBeenCalledWith(
      [...designHash].map((b) => b.toString(16).padStart(2, '0')).join(''),
    )
  })

  it('refuses a design that does not match the record’s hash, without loading the renderer', async () => {
    const { redraw, target, openPublishedDesign } = setUp(new TextEncoder().encode('CNSNAP-other'))
    target.value = { record: record({ designHash }), url: 'u' }
    await flushPromises()
    expect(redraw.state.value).toEqual({ phase: 'failed', problem: 'mismatch' })
    expect(openPublishedDesign).not.toHaveBeenCalled()
  })

  it('says when the issuer published no design', async () => {
    const { redraw, target } = setUp(null)
    target.value = { record: record({ designHash }), url: 'u' }
    await flushPromises()
    expect(redraw.state.value).toEqual({ phase: 'failed', problem: 'not_published' })
    target.value = { record: record(), url: 'u' }
    await flushPromises()
    expect(redraw.state.value).toEqual({ phase: 'none' })
  })

  it('draws again with a matched name, reusing the opened design', async () => {
    const { target, name, draws, openPublishedDesign, scope, dispose } = setUp()
    target.value = { record: record({ designHash }), url: 'u' }
    await flushPromises()
    name.value = 'Ada Lovelace'
    await flushPromises()
    expect(draws.map((d) => d.shownName)).toEqual([null, 'Ada Lovelace'])
    expect(openPublishedDesign).toHaveBeenCalledOnce()
    scope.stop()
    await flushPromises()
    expect(dispose).toHaveBeenCalled()
  })
})
