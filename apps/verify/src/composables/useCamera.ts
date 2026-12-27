import { onScopeDispose, shallowRef, type ShallowRef } from 'vue'

export type CameraProblem = 'denied' | 'no_camera' | 'unsupported' | 'failed'

export type CameraState =
  | { readonly phase: 'off' }
  | { readonly phase: 'starting' }
  | { readonly phase: 'on' }
  | { readonly phase: 'failed'; readonly problem: CameraProblem }

export interface Camera {
  readonly state: ShallowRef<CameraState>
  /** Asks for the back camera and plays it in the video element. */
  start(video: HTMLVideoElement): Promise<boolean>
  /** Stops every track, so the camera light goes off. */
  stop(): void
}

export interface CameraOptions {
  readonly mediaDevices?: Pick<MediaDevices, 'getUserMedia'> | undefined
}

export function useCamera(options: CameraOptions = {}): Camera {
  const devices =
    'mediaDevices' in options ? options.mediaDevices : globalThis.navigator?.mediaDevices
  const state = shallowRef<CameraState>({ phase: 'off' })
  let stream: MediaStream | null = null
  let attempt = 0

  function stop(): void {
    attempt++
    stream?.getTracks().forEach((track) => track.stop())
    stream = null
    if (state.value.phase !== 'failed') state.value = { phase: 'off' }
  }

  async function start(video: HTMLVideoElement): Promise<boolean> {
    stop()
    const mine = attempt
    if (!devices?.getUserMedia) {
      state.value = { phase: 'failed', problem: 'unsupported' }
      return false
    }
    state.value = { phase: 'starting' }
    try {
      const opened = await devices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      if (mine !== attempt) {
        opened.getTracks().forEach((track) => track.stop())
        return false
      }
      stream = opened
      video.srcObject = opened
      await video.play().catch(() => undefined)
      state.value = { phase: 'on' }
      return true
    } catch (error) {
      if (mine === attempt) state.value = { phase: 'failed', problem: cameraProblem(error) }
      return false
    }
  }

  onScopeDispose(stop)
  return { state, start, stop }
}

export function cameraProblem(error: unknown): CameraProblem {
  const name = (error as { name?: unknown } | null)?.name
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') {
    return name === 'NotReadableError' ? 'failed' : 'no_camera'
  }
  return 'failed'
}

export const CAMERA_MESSAGES: Readonly<Record<CameraProblem, string>> = {
  denied:
    'Camera access is blocked. Allow the camera for this site in your browser settings, or upload a photo of the QR code instead.',
  no_camera: 'No camera found. Upload a photo of the QR code instead.',
  unsupported: 'This browser can’t use the camera here. Upload a photo of the QR code instead.',
  failed:
    'The camera could not start. It may be in use by another app. Close it and try again, or upload a photo.',
}
