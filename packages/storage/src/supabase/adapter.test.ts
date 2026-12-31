import { describe, expect, it } from 'vitest'
import { StorageError } from '../errors.ts'
import { blockingTeams } from './account.ts'
import { chunkRows, BATCH_CHUNK_ROWS, requireKeyId } from './batches.ts'
import { byteaToBytes, bytesToBytea, optionalBytes } from './bytea.ts'
import { assetReferences, rewriteIds } from './copy.ts'
import { CN_CODES, toStorageError } from './errors.ts'
import { narrow, toBatch, toBatchRow, toList, toVersionSummary } from './mappers.ts'
import { readPages } from './paging.ts'

describe('bytea', () => {
  it('round-trips bytes through PostgREST hex text', () => {
    const bytes = Uint8Array.of(0, 1, 15, 16, 127, 128, 255)
    expect(bytesToBytea(bytes)).toBe('\\x00010f107f80ff')
    expect(byteaToBytes('\\x00010f107f80ff')).toEqual(bytes)
    expect(byteaToBytes('\\x')).toEqual(new Uint8Array())
    expect(byteaToBytes('\\xABcd')).toEqual(Uint8Array.of(0xab, 0xcd))
    expect(optionalBytes(null)).toBeNull()
  })

  it('refuses anything but hex', () => {
    for (const value of ['0102', '\\x012', '\\xzz', 'AQI=']) {
      expect(() => byteaToBytes(value)).toThrow(StorageError)
    }
  })
})

describe('error mapping', () => {
  const pg = (code: string, message = 'x', details = '') => ({ code, message, details, hint: null })

  it('maps every CN code to a typed error with its reason', () => {
    for (const [cn, expected] of Object.entries(CN_CODES)) {
      const error = toStorageError(pg(cn, expected.reason))
      expect(error).toMatchObject({ code: expected.code, reason: expected.reason })
    }
  })

  it('tells limits, locks, forbidden and not-found apart', () => {
    expect(toStorageError(pg('CN002', 'storage_limit'))).toMatchObject({
      code: 'limit',
      reason: 'storage_limit',
    })
    expect(toStorageError(pg('CN005', 'team_limit'))).toMatchObject({ code: 'limit' })
    const locked = toStorageError(pg('CN030', 'design_locked', 'holder-id'))
    expect(locked).toMatchObject({ code: 'locked', detail: 'holder-id' })
    expect(locked.message).not.toContain('holder-id')
    expect(toStorageError(pg('CN031', 'lock_lost', 'h'))).toMatchObject({
      code: 'design-lock-lost',
      detail: 'h',
    })
    expect(toStorageError(pg('CN011', 'forbidden', 'Needs the admin role'))).toMatchObject({
      code: 'forbidden',
      message: 'Needs the admin role',
    })
    expect(toStorageError(pg('42501'))).toMatchObject({ code: 'forbidden' })
    expect(toStorageError(pg('CN012', 'not_found'))).toMatchObject({ code: 'not-found' })
    const teams = '[{"id": "t1", "name": "Robotics"}, {"id": 2}]'
    const owns = toStorageError(pg('CN044', 'owns_shared_teams', teams))
    expect(owns).toMatchObject({ code: 'conflict', reason: 'owns_shared_teams', detail: teams })
    expect(owns.message).toBe('Hand over your shared teams first')
    expect(blockingTeams(owns)).toEqual([{ id: 't1', name: 'Robotics' }])
    expect(blockingTeams(toStorageError(pg('CN044', 'owns_shared_teams', '{')))).toEqual([])
    expect(blockingTeams(toStorageError(pg('CN010', 'last_owner')))).toBeNull()
    expect(toStorageError(pg('PGRST116'), 'Design')).toMatchObject({
      code: 'not-found',
      message: 'Design not found',
    })
  })

  it('maps Postgres, PostgREST, Storage, Auth and network failures', () => {
    expect(toStorageError(pg('23503'))).toMatchObject({ code: 'invalid' })
    expect(toStorageError(pg('23505'))).toMatchObject({ code: 'conflict' })
    expect(toStorageError(pg('PGRST301'))).toMatchObject({ code: 'unauthenticated' })
    expect(toStorageError(pg('XX000', 'boom'))).toMatchObject({ code: 'internal' })
    expect(toStorageError({ message: 'TypeError: fetch failed', code: '' })).toMatchObject({
      code: 'offline',
    })
    expect(toStorageError(new TypeError('Failed to fetch'))).toMatchObject({ code: 'offline' })

    const storage = (message: string, status: number) => ({
      __isStorageError: true,
      name: 'StorageApiError',
      message,
      status,
    })
    expect(toStorageError(storage('database error, code: CN004', 400))).toMatchObject({
      code: 'invalid',
      reason: 'file_size_mismatch',
    })
    expect(toStorageError(storage('database error, code: CN002', 400))).toMatchObject({
      code: 'limit',
    })
    expect(
      toStorageError(storage('new row violates row-level security policy', 400)),
    ).toMatchObject({ code: 'forbidden' })
    expect(toStorageError(storage('Object not found', 400), 'Asset')).toMatchObject({
      code: 'not-found',
      message: 'Asset not found',
    })
    expect(toStorageError(storage('The resource already exists', 409))).toMatchObject({
      code: 'conflict',
    })

    const auth = (code: string, status: number) => ({
      __isAuthError: true,
      name: 'AuthApiError',
      message: code,
      code,
      status,
    })
    expect(toStorageError(auth('invalid_credentials', 400))).toMatchObject({
      code: 'invalid',
      reason: 'auth:invalid_credentials',
    })
    expect(toStorageError(auth('over_email_send_rate_limit', 429))).toMatchObject({
      code: 'limit',
    })
    expect(toStorageError(auth('session_not_found', 403))).toMatchObject({
      code: 'unauthenticated',
    })
  })

  it('keeps StorageErrors as they are', () => {
    const error = new StorageError('conflict', 'x')
    expect(toStorageError(error)).toBe(error)
  })
})

describe('mappers', () => {
  const at = '2026-12-27T10:00:00.123+00:00'

  it('maps snake_case rows and times', () => {
    expect(
      toList({
        id: 'l',
        team_id: 't',
        project_id: 'p',
        name: 'L',
        columns: ['A'],
        field_map: { A: null },
        source: null,
        row_count: 2,
        photo_count: 1,
        created_at: at,
        updated_at: at,
        purged_at: null,
      }),
    ).toEqual({
      id: 'l',
      projectId: 'p',
      name: 'L',
      columns: ['A'],
      fieldMap: { A: null },
      source: null,
      rowCount: 2,
      photoCount: 1,
      createdAt: Date.parse(at),
      updatedAt: Date.parse(at),
      purgedAt: null,
    })
    expect(
      toBatchRow({
        id: 'r',
        team_id: 't',
        batch_id: 'b',
        position: 0,
        values: { A: '1' },
        record: '\\x0102',
        signature: null,
      }),
    ).toEqual({
      id: 'r',
      batchId: 'b',
      position: 0,
      values: { A: '1' },
      record: Uint8Array.of(1, 2),
      signature: null,
    })
  })

  it('narrows text columns with CHECK constraints', () => {
    expect(narrow('owner', ['owner', 'admin'], 'role')).toBe('owner')
    expect(() => narrow('root', ['owner', 'admin'], 'role')).toThrow(StorageError)
    expect(() =>
      toVersionSummary(
        { id: 'v', design_id: 'd', number: 1, reason: 'other', label: null, created_at: at },
        false,
      ),
    ).toThrow(/version reason/)
    const batch = {
      id: 'b',
      team_id: 't',
      project_id: 'p',
      design_id: null,
      design_version_id: null,
      recipient_list_id: null,
      key_id: null,
      kind: 'plain',
      status: 'done',
      row_count: 0,
      options: null,
      created_at: at,
      updated_at: at,
      purged_at: null,
    }
    expect(() => toBatch(batch)).toThrow(/batch status/)
    expect(toBatch({ ...batch, status: 'issued' }).status).toBe('issued')
  })
})

describe('paging', () => {
  function table(size: number, maxRows = 1000) {
    const calls: [number, number][] = []
    const rows = Array.from({ length: size }, (_, i) => i)
    const query = async (from: number, to: number) => {
      calls.push([from, to])
      return { data: rows.slice(from, Math.min(to + 1, from + maxRows)), error: null }
    }
    return { calls, query }
  }

  it('reads everything in pages of max_rows', async () => {
    const { calls, query } = table(2500)
    expect(await readPages(query)).toHaveLength(2500)
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ])
  })

  it('reads one page window', async () => {
    const { calls, query } = table(2500)
    const rows = await readPages(query, { offset: 998, limit: 1004 })
    expect(rows[0]).toBe(998)
    expect(rows).toHaveLength(1004)
    expect(calls).toEqual([
      [998, 1997],
      [1998, 2001],
    ])
  })

  it('stops on a short page and rejects bad pages', async () => {
    const { calls, query } = table(1000)
    expect(await readPages(query)).toHaveLength(1000)
    expect(calls).toHaveLength(2)
    await expect(readPages(query, { offset: -1 })).rejects.toMatchObject({ code: 'invalid' })
  })

  it('throws the mapped error', async () => {
    await expect(
      readPages(async () => ({ data: null, error: { code: '42501', message: 'denied' } })),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })
})

describe('batch key IDs', () => {
  it('accepts 16 lower-case hex characters or nothing', () => {
    expect(requireKeyId('0a'.repeat(8))).toBe('0a'.repeat(8))
    expect(requireKeyId(null)).toBeNull()
    expect(requireKeyId(undefined)).toBeNull()
    for (const bad of ['0A'.repeat(8), '0a'.repeat(7), '00000000-0000-7000-8000-000000000001']) {
      expect(() => requireKeyId(bad)).toThrow(StorageError)
    }
  })

  it('maps key_id to keyId', () => {
    const at = new Date(0).toISOString()
    const row = {
      id: 'b',
      team_id: 't',
      project_id: 'p',
      design_id: null,
      design_version_id: null,
      recipient_list_id: null,
      key_id: 'ab'.repeat(8),
      kind: 'verifiable',
      status: 'issued',
      row_count: 0,
      options: null,
      created_at: at,
      updated_at: at,
      purged_at: null,
    }
    expect(toBatch(row).keyId).toBe('ab'.repeat(8))
  })
})

describe('batch chunks', () => {
  const row = (record: string | null = null) => ({ values: {}, record, signature: null })

  it('splits by row count and by size', () => {
    const rows = Array.from({ length: BATCH_CHUNK_ROWS * 2 + 5 }, () => row())
    expect(chunkRows(rows).map((part) => part.length)).toEqual([1000, 1000, 5])
    const big = Array.from({ length: 100 }, () => row('\\x' + 'ab'.repeat(65536)))
    const parts = chunkRows(big)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.flat()).toHaveLength(100)
    expect(chunkRows([])).toEqual([[]])
  })
})

describe('copy helpers', () => {
  const list = '0190f000-0000-7000-8000-000000000001'
  const copy = '0190f000-0000-7000-8000-0000000000ff'
  const sha = 'a'.repeat(64)

  it('rewrites mapped IDs in values, inside strings and in keys', () => {
    const ids = new Map([[list, copy]])
    expect(
      rewriteIds(
        {
          listId: list,
          note: `photo:${list}:x`,
          [list]: [1, null, true, { nested: list }],
          other: '0190f000-0000-7000-8000-000000000002',
          asset: sha,
        },
        ids,
      ),
    ).toEqual({
      listId: copy,
      note: `photo:${copy}:x`,
      [copy]: [1, null, true, { nested: copy }],
      other: '0190f000-0000-7000-8000-000000000002',
      asset: sha,
    })
  })

  it('finds the asset hashes a design references', () => {
    const doc = {
      page: { background: { kind: 'pdf', asset: sha, page: 0 } },
      elements: [{ font: { family: `asset:${'b'.repeat(64)}` } }, { family: 'bundled:noto' }],
    }
    expect([...assetReferences(doc)].sort()).toEqual([sha, 'b'.repeat(64)])
  })
})
