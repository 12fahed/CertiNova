import { Channel } from '@tauri-apps/api/core'
import type { AvailableUpdate, DownloadProgress, UpdateService } from '@/lib/updates/updates.ts'
import { messageOf, type Invoke } from './ipc.ts'

interface ProgressChannel {
  onmessage: (progress: DownloadProgress) => void
}

async function call<T>(invoke: Invoke, command: string, args?: Record<string, unknown>) {
  try {
    return (await invoke(command, args)) as T
  } catch (error) {
    throw new Error(messageOf(error), { cause: error })
  }
}

/** The app's updater (src-tauri/src/updates.rs): GitHub Releases, signed update files. */
export function updateService(
  invoke: Invoke,
  channel: () => ProgressChannel = () => new Channel<DownloadProgress>(),
): UpdateService {
  return {
    check: () => call<AvailableUpdate | null>(invoke, 'update_check'),
    async install(onProgress) {
      const progress = channel()
      progress.onmessage = onProgress
      await call(invoke, 'update_install', { onProgress: progress })
    },
    restart: () => call(invoke, 'update_restart'),
    openReleasePage: () => call(invoke, 'update_open_page'),
  }
}
