import { LIMITS, type DirectoryClient } from '@certinova/directory-client'
import { computeDesignHash } from '@certinova/record'
import { toHex } from './hex.ts'

export type DesignProblem = 'not_published' | 'mismatch' | 'unreachable'

export type DesignLoad =
  | { readonly ok: true; readonly bytes: Uint8Array }
  | { readonly ok: false; readonly problem: DesignProblem }

/**
 * Downloads the published design the record's `d` names and checks that the bytes hash to `d`,
 * so the directory cannot swap in another picture.
 */
export async function loadPublishedDesign(
  directory: Pick<DirectoryClient, 'design'>,
  designHash: Uint8Array,
): Promise<DesignLoad> {
  let bytes: Uint8Array | null
  try {
    bytes = await directory.design(toHex(designHash))
  } catch {
    return { ok: false, problem: 'unreachable' }
  }
  if (!bytes) return { ok: false, problem: 'not_published' }
  if (bytes.length > LIMITS.designBytes || !sameBytes(computeDesignHash(bytes), designHash)) {
    return { ok: false, problem: 'mismatch' }
  }
  return { ok: true, bytes }
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i])
}
