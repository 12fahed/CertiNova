import { describe, expect, it } from 'vitest'
import {
  checkBrowserSupport,
  messageForReason,
  normaliseReasons,
  supportsModuleWorkers,
} from './browser-support.ts'

class ModuleWorker {
  constructor(_url: string, options?: { type?: string }) {
    void options?.type
  }
  terminate(): void {}
}

class ClassicWorker {
  constructor(_url: string) {}
  terminate(): void {}
}

function fullEnv(overrides: Record<string, unknown> = {}): typeof globalThis {
  return {
    Object,
    Array,
    String,
    structuredClone: () => undefined,
    isSecureContext: true,
    Worker: ModuleWorker,
    navigator: {
      storage: { getDirectory: () => Promise.resolve({}) },
      locks: { request: () => Promise.resolve() },
    },
    CompressionStream: class {},
    DecompressionStream: class {},
    indexedDB: {},
    ...overrides,
  } as unknown as typeof globalThis
}

describe('checkBrowserSupport', () => {
  it('passes when every feature is there', () => {
    expect(checkBrowserSupport(fullEnv())).toEqual({ ok: true, missing: [] })
  })

  it('lists OPFS and Web Locks when the storage APIs are missing', () => {
    const report = checkBrowserSupport(fullEnv({ navigator: { storage: {} } }))
    expect(report.ok).toBe(false)
    expect(report.missing).toEqual(['opfs', 'web-locks'])
  })

  it('flags classic-only workers as missing module workers', () => {
    expect(checkBrowserSupport(fullEnv({ Worker: ClassicWorker })).missing).toEqual([
      'module-workers',
    ])
  })

  it('flags no workers, insecure pages, compression and IndexedDB', () => {
    const report = checkBrowserSupport(
      fullEnv({
        Worker: undefined,
        isSecureContext: false,
        CompressionStream: undefined,
        indexedDB: undefined,
      }),
    )
    expect(report.missing).toEqual([
      'secure-context',
      'workers',
      'module-workers',
      'compression-streams',
      'indexeddb',
    ])
  })

  it('treats a throwing check as missing', () => {
    const navigator = {
      get storage(): never {
        throw new Error('blocked')
      },
      locks: { request: () => Promise.resolve() },
    }
    expect(checkBrowserSupport(fullEnv({ navigator })).missing).toEqual(['opfs'])
  })
})

describe('supportsModuleWorkers', () => {
  it('detects engines that read the worker type option', () => {
    expect(supportsModuleWorkers(fullEnv())).toBe(true)
    expect(supportsModuleWorkers(fullEnv({ Worker: ClassicWorker }))).toBe(false)
  })
})

describe('messageForReason', () => {
  it('maps the storage layer reasons to the same messages as the feature checks', () => {
    expect(messageForReason('no-opfs')).toEqual(messageForReason('opfs'))
    expect(messageForReason('no-web-locks')).toEqual(messageForReason('web-locks'))
    expect(messageForReason('no-worker')).toEqual(messageForReason('workers'))
    expect(messageForReason('no-sync-access-handle')).toEqual(messageForReason('opfs'))
  })

  it('points private windows and full disks to a fix, not another browser', () => {
    expect(messageForReason('storage-blocked').detail).toContain('private window')
    expect(messageForReason('storage-blocked').suggestBrowsers).toBe(false)
    expect(messageForReason('storage-full').suggestBrowsers).toBe(false)
    expect(messageForReason('init-failed').suggestBrowsers).toBe(true)
  })

  it('falls back for unknown codes, including prototype keys', () => {
    expect(messageForReason('something-new')).toEqual(messageForReason('unknown'))
    expect(messageForReason('toString')).toEqual(messageForReason('unknown'))
  })
})

describe('normaliseReasons', () => {
  it('collapses unknown codes and duplicates', () => {
    expect(normaliseReasons(['opfs', 'weird', 'opfs', 'other'])).toEqual(['opfs', 'unknown'])
  })

  it('never returns an empty list', () => {
    expect(normaliseReasons([])).toEqual(['unknown'])
  })
})
