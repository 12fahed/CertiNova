// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { cameraProblem, useCamera } from './useCamera.ts'

function fakeStream() {
  const track = { stop: vi.fn() }
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track }
}

function video() {
  const element = document.createElement('video')
  element.play = vi.fn(async () => {})
  Object.defineProperty(element, 'srcObject', { writable: true, value: null })
  return element
}

describe('useCamera', () => {
  it('asks for the back camera and stops its tracks', async () => {
    const { stream, track } = fakeStream()
    const getUserMedia = vi.fn(async () => stream)
    const scope = effectScope()
    const camera = scope.run(() => useCamera({ mediaDevices: { getUserMedia } }))!
    const element = video()
    expect(await camera.start(element)).toBe(true)
    expect(getUserMedia).toHaveBeenCalledWith({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    })
    expect(element.srcObject).toBe(stream)
    expect(camera.state.value).toEqual({ phase: 'on' })
    scope.stop()
    expect(track.stop).toHaveBeenCalled()
  })

  it('explains a blocked or missing camera', async () => {
    const denied = useCamera({
      mediaDevices: {
        getUserMedia: async () => Promise.reject(new DOMException('no', 'NotAllowedError')),
      },
    })
    expect(await denied.start(video())).toBe(false)
    expect(denied.state.value).toEqual({ phase: 'failed', problem: 'denied' })
    const none = useCamera({ mediaDevices: undefined })
    await none.start(video())
    expect(none.state.value).toEqual({ phase: 'failed', problem: 'unsupported' })
    expect(cameraProblem(new DOMException('x', 'NotFoundError'))).toBe('no_camera')
    expect(cameraProblem(new DOMException('x', 'NotReadableError'))).toBe('failed')
  })

  it('stops a stream that arrives after the dialog closed', async () => {
    const { stream, track } = fakeStream()
    let resolve!: (value: MediaStream) => void
    const camera = useCamera({
      mediaDevices: { getUserMedia: () => new Promise<MediaStream>((r) => (resolve = r)) },
    })
    const started = camera.start(video())
    camera.stop()
    resolve(stream)
    expect(await started).toBe(false)
    expect(track.stop).toHaveBeenCalled()
  })
})
