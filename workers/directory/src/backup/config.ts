import type { Bindings } from '../bindings.ts'
import { S3ObjectStore, type ObjectStore } from '../storage/object-store.ts'
import type { BackupSource } from '../services/backup.ts'
import { decodeBase64Url } from './format.ts'

export type BackupSetup =
  | {
      readonly ok: true
      readonly objects: ObjectStore
      readonly publicKey: Uint8Array
      readonly sources: readonly BackupSource[]
    }
  | { readonly ok: false; readonly reason: 'not_configured' | 'bad_public_key' }

const REQUIRED = [
  'BACKUP_PUBLIC_KEY',
  'STORAGE_BUCKET_BACKUPS',
  'STORAGE_S3_ENDPOINT',
  'STORAGE_S3_REGION',
  'STORAGE_ACCESS_KEY_ID',
  'STORAGE_SECRET_ACCESS_KEY',
] as const

/** Backups need the operator's public key and the backups bucket. Anything missing turns them off. */
export function backupSetup(env: Bindings): BackupSetup {
  if (REQUIRED.some((name) => !env[name]?.trim())) return { ok: false, reason: 'not_configured' }
  let publicKey: Uint8Array
  try {
    publicKey = decodeBase64Url(env.BACKUP_PUBLIC_KEY!.trim())
  } catch {
    return { ok: false, reason: 'bad_public_key' }
  }
  if (publicKey.length !== 32) return { ok: false, reason: 'bad_public_key' }
  return {
    ok: true,
    publicKey,
    objects: new S3ObjectStore({
      endpoint: env.STORAGE_S3_ENDPOINT,
      region: env.STORAGE_S3_REGION,
      bucket: env.STORAGE_BUCKET_BACKUPS,
      accessKeyId: env.STORAGE_ACCESS_KEY_ID,
      secretAccessKey: env.STORAGE_SECRET_ACCESS_KEY,
    }),
    sources: [
      { name: 'directory', db: env.DB },
      { name: 'metrics', db: env.METRICS },
    ],
  }
}
