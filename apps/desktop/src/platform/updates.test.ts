import { describe, expect, it } from 'vitest'
import type { DownloadProgress } from '@/lib/updates/updates.ts'
import type { Invoke } from './ipc.ts'
import { updateService } from './updates.ts'

const found = {
  version: '2.1.0',
  currentVersion: '2.0.0',
  notes: 'Faster exports',
  date: '2027-02-01T00:00:00Z',
  install: 'install',
  exitsToInstall: false,
  releasePage: 'https://github.com/12fahed/CertiNova/releases/tag/desktop-v2.1.0',
}

describe('update service', () => {
  it('checks, installs with progress through a channel, restarts and opens the page', async () => {
    const calls: string[] = []
    const invoke: Invoke = async (command, args) => {
      calls.push(command)
      if (command === 'update_check') return found
      if (command === 'update_install') {
        const channel = (args as { onProgress: { onmessage: (p: DownloadProgress) => void } })
          .onProgress
        channel.onmessage({ downloaded: 5, total: 10 })
      }
      return null
    }
    const service = updateService(invoke, () => ({ onmessage: () => undefined }))
    expect(await service.check()).toEqual(found)
    const seen: DownloadProgress[] = []
    await service.install((progress) => seen.push(progress))
    expect(seen).toEqual([{ downloaded: 5, total: 10 }])
    await service.restart()
    await service.openReleasePage()
    expect(calls).toEqual(['update_check', 'update_install', 'update_restart', 'update_open_page'])
  })

  it('turns rejections into errors with the app message', async () => {
    const invoke: Invoke = async () => {
      throw { code: 'update', message: 'the signature does not match' }
    }
    const service = updateService(invoke, () => ({ onmessage: () => undefined }))
    await expect(service.check()).rejects.toThrow('the signature does not match')
    await expect(service.install(() => undefined)).rejects.toThrow('the signature does not match')
  })
})
