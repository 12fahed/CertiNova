import { vi } from 'vitest'
import type { VerifyServices } from '@/composables/services.ts'
import { checkCertificate, type PublicDirectory } from '@/lib/check.ts'
import type { QrReader } from '@/lib/qr/reader.ts'
import { TODAY, directorySigner, fakeDirectory } from './fixtures.ts'

export interface FakeServicesOptions {
  readonly directory?: PublicDirectory
  readonly design?: (hash: string) => Promise<Uint8Array | null>
  readonly report?: NonNullable<VerifyServices['directory']>['report']
  readonly qr?: QrReader
  readonly redraw?: VerifyServices['loadRedraw']
}

export function fakeServices(options: FakeServicesOptions = {}) {
  const directory = options.directory ?? fakeDirectory().directory
  const report = vi.fn(options.report ?? (async () => ({ id: 'r' })))
  const services: VerifyServices = {
    directory: { design: options.design ?? (async () => null), report },
    check: (fragment) =>
      checkCertificate(fragment, {
        directory,
        directoryKeys: [directorySigner.publicKey],
        today: TODAY,
      }),
    qrReader: async () =>
      options.qr ?? { engine: 'zxing', image: async () => [], frame: async () => [] },
    loadRedraw:
      options.redraw ??
      (async () => {
        throw new Error('no redraw in this test')
      }),
  }
  return { services, report }
}
