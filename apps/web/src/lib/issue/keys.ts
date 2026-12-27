import type { KeyProvider } from '@/lib/generate/index.ts'

/**
 * Download again: every row reuses its stored record, so nothing is signed. The engine still
 * asks verifiable jobs for a signer; this one refuses to sign.
 */
export const storedRecordsOnly: KeyProvider = {
  signer: async () => ({
    publicKey: new Uint8Array(32),
    sign: () => Promise.reject(new Error('Download again never signs')),
  }),
}
