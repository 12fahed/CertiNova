import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { backupSetup } from '../src/backup/config.ts'
import { dumpDatabase, emptyStats, oneLine } from '../src/backup/dump.ts'
import {
  BackupFormatError,
  decodeHeader,
  decryptBackup,
  encodeBase64Url,
  encryptBackup,
  type DecryptKey,
} from '../src/backup/format.ts'
import { backupKey, expiredBackups } from '../src/backup/retention.ts'
import type { Bindings } from '../src/bindings.ts'
import { runScheduled } from '../src/scheduled.ts'
import { BackupService } from '../src/services/backup.ts'
import { MemoryObjectStore, S3ObjectStore } from '../src/storage/object-store.ts'
import { MS_PER_DAY } from '../src/time.ts'
import { createHarness, createTeam, NOW, recordingLogger, registerKey } from './harness.ts'

async function operatorKey(): Promise<DecryptKey> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair
  const publicKey = new Uint8Array(
    (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer,
  )
  return { privateKey: pair.privateKey, publicKey }
}

async function collect(source: AsyncIterable<Uint8Array>): Promise<Uint8Array> {
  const parts: Uint8Array[] = []
  for await (const part of source) parts.push(part)
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

async function* from(...pieces: string[]): AsyncGenerator<string> {
  for (const piece of pieces) yield piece
}

/** Splits SQL text into statements, minding quotes and comments, as wrangler does. */
function splitSql(text: string): string[] {
  const statements: string[] = []
  let current = ''
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (char === "'" || char === '"') {
      const end = text.indexOf(char, i + 1)
      let close = end
      while (text[close + 1] === char) close = text.indexOf(char, close + 2)
      current += text.slice(i, close + 1)
      i = close
    } else if (char === '-' && text[i + 1] === '-') {
      const end = text.indexOf('\n', i)
      const stop = end < 0 ? text.length : end
      // Comments at the top level are dropped; inside a statement they are kept as written.
      if (current.trim()) current += text.slice(i, stop)
      i = stop - 1
    } else if (char === ';') {
      if (current.trim()) statements.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }
  if (current.trim()) statements.push(current.trim())
  return statements
}

async function userObjects(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT type, name, sql FROM sqlite_master
       WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
         AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'
       ORDER BY type, name`,
    )
    .all<{ type: string; name: string; sql: string }>()
  return results
}

async function snapshot(db: D1Database) {
  const objects = await userObjects(db)
  const tables: Record<string, unknown[]> = {}
  for (const table of objects.filter((object) => object.type === 'table')) {
    const { results: columns } = await db.prepare(`PRAGMA table_info("${table.name}")`).all()
    const order = columns.map((_, i) => i + 1).join(', ')
    const { results } = await db
      .prepare(`SELECT * FROM "${table.name}" ORDER BY ${order}`)
      .all<Record<string, unknown>>()
    tables[table.name] = results
  }
  return { objects, tables }
}

async function restore(db: D1Database, sql: string): Promise<void> {
  const drops = (await userObjects(db))
    .filter((object) => object.type === 'table')
    .map((object) => db.prepare(`DROP TABLE "${object.name}"`))
  if (drops.length > 0) {
    await db.batch([db.prepare('PRAGMA defer_foreign_keys = on'), ...drops])
  }
  await db.batch(splitSql(sql).map((statement) => db.prepare(statement)))
}

async function seedDirectory() {
  const h = await createHarness()
  const team = await createTeam(h, 'Café "Quotes" \'n\' Lines\nSecond line')
  const { keyId } = await registerKey(h, team)
  await h.deps.stores.issuers.upsert(team.teamId, 'Café "Quotes" \'n\' Lines\r\nŁódź 🎓', NOW)
  const ids = Array.from({ length: 7 }, (_, i) => i.toString(16).padStart(32, '0'))
  await h.deps.stores.revocations.add(keyId, team.teamId, ids, 'superseded', NOW)
  await h.deps.stores.domains.insert(
    {
      teamId: team.teamId,
      domain: `d${Date.now()}.example`,
      token: 'aa',
      status: 'pending',
      createdAt: NOW,
      verifiedAt: null,
      lastCheckedAt: null,
      failedChecks: 0,
      lastFailedDay: null,
      recheckedAt: null,
    },
    10,
  )
  await env.METRICS.prepare(
    `INSERT OR REPLACE INTO rollups (id, ran_at, from_day, to_day, deleted) VALUES (1, ?1, 1, 2, 9007199254740991)`,
  )
    .bind(NOW)
    .run()
  return { h, team, keyId }
}

describe('SQL dump', () => {
  it('keeps every row on one line, newlines included', () => {
    expect(oneLine("'a\nb','c\r\nd'")).toBe("'a'||char(10)||'b','c'||char(13)||''||char(10)||'d'")
  })

  it('pages through rowid and composite-key tables', async () => {
    await seedDirectory()
    const pageSize = 2
    const stats = emptyStats()
    let sql = ''
    for await (const piece of dumpDatabase(env.DB, { pageSize }, stats)) sql += piece
    const revocations = (await env.DB.prepare('SELECT count(*) AS n FROM revocations').first<{
      n: number
    }>())!.n
    expect(revocations).toBeGreaterThan(pageSize * 2)
    expect(sql.match(/^INSERT INTO "revocations"/gm)?.length).toBe(
      Math.ceil(revocations / pageSize),
    )
    // One query for the schema, then per table its columns and one per page (plus an empty one).
    expect(stats.queries).toBeGreaterThan(stats.tables * 2)
  })

  it('restores into an empty database exactly, for both databases', async () => {
    await seedDirectory()
    for (const db of [env.DB, env.METRICS]) {
      let sql = ''
      for await (const piece of dumpDatabase(db, { pageSize: 3, statementChars: 200 })) sql += piece
      expect(sql).toMatch(/^PRAGMA defer_foreign_keys = on;$/m)
      await restore(env.RESTORE, sql)
      expect(await snapshot(env.RESTORE)).toEqual(await snapshot(db))
    }
  })
})

describe('backup file format', () => {
  it('decrypts what it encrypted, across chunk boundaries', async () => {
    const key = await operatorKey()
    for (const text of ['', 'x', 'a'.repeat(64), 'b'.repeat(65), 'c'.repeat(200)]) {
      const file = await collect(
        encryptBackup(from(text.slice(0, 7), text.slice(7)), {
          recipientPublicKey: key.publicKey,
          database: 'directory',
          created: NOW,
          chunkSize: 64,
        }),
      )
      const { header, plaintext } = await decryptBackup(file, key)
      expect(new TextDecoder().decode(plaintext)).toBe(text)
      expect(header).toMatchObject({
        version: 1,
        database: 'directory',
        created: NOW,
        chunkSize: 64,
      })
    }
  })

  it('uses a fresh ephemeral key for every backup', async () => {
    const key = await operatorKey()
    const options = { recipientPublicKey: key.publicKey, database: 'metrics', created: NOW }
    const a = decodeHeader(await collect(encryptBackup(from('same'), options))).header
    const b = decodeHeader(await collect(encryptBackup(from('same'), options))).header
    expect(a.ephemeralPublicKey).not.toEqual(b.ephemeralPublicKey)
    expect(a.salt).not.toEqual(b.salt)
  })

  it('detects tampering, truncation, appended data and a wrong key', async () => {
    const key = await operatorKey()
    const file = await collect(
      encryptBackup(from('z'.repeat(300)), {
        recipientPublicKey: key.publicKey,
        database: 'directory',
        created: NOW,
        chunkSize: 64,
      }),
    )
    const { length } = decodeHeader(file)
    const cases: [string, Uint8Array, RegExp][] = []
    const flip = (at: number) => {
      const copy = file.slice()
      copy[at]! ^= 1
      return copy
    }
    cases.push(['chunk byte', flip(length + 64 + 16 + 3), /chunk 1 failed authentication/])
    cases.push(['created time', flip(length - 20), /chunk 0 failed authentication/])
    cases.push(['last chunk dropped', file.slice(0, file.length - (300 % 64) - 16), /chunk 3/])
    cases.push(['data appended', new Uint8Array([...file, 1, 2, 3]), /failed authentication/])
    cases.push(['magic', flip(0), /not a CertiNova backup/])
    for (const [name, bytes, message] of cases) {
      await expect(decryptBackup(bytes, key), name).rejects.toThrow(message)
    }
    await expect(decryptBackup(file, await operatorKey())).rejects.toThrow(/another key/)
    await expect(decryptBackup(file.slice(), key)).resolves.toBeDefined()
    await expect(decryptBackup(flip(length + 1), key)).rejects.toBeInstanceOf(BackupFormatError)
  })
})

describe('backup retention', () => {
  const prefix = 'd1/directory/'
  const keys = (days: number, start = Date.UTC(2025, 0, 1)) =>
    Array.from({ length: days }, (_, i) =>
      backupKey('directory', start + i * MS_PER_DAY).replace('d1/directory/', prefix),
    )

  it('names backups by UTC date', () => {
    expect(backupKey('metrics', Date.UTC(2026, 0, 5, 23, 59))).toBe('d1/metrics/2026/01/05.cnbak')
  })

  it('keeps the newest 30 and the first backup of the newest 12 months', () => {
    const all = keys(500)
    const expired = new Set(expiredBackups(all, prefix))
    const kept = all.filter((key) => !expired.has(key))
    expect(kept.slice(-30)).toEqual(all.slice(-30))
    const monthly = kept.slice(0, -30)
    expect(monthly.every((key) => key.endsWith('/01.cnbak'))).toBe(true)
    // The newest 12 months: the last one or two are inside the 30 days already.
    const months = new Set(kept.map((key) => key.slice(prefix.length, prefix.length + 7)))
    expect(months.size).toBe(12)
    expect(kept.length).toBeLessThanOrEqual(30 + 12)
  })

  it('treats the earliest backup of a month as its monthly one', () => {
    const all = ['d1/directory/2025/03/04.cnbak', 'd1/directory/2025/03/09.cnbak']
    expect(expiredBackups(all, prefix, { daily: 0, monthly: 1 })).toEqual([all[1]])
  })

  it('never deletes the last backups when the cron stopped, nor other keys', () => {
    const all = [...keys(10), 'd1/directory/notes.txt', 'd1/directory/2025/13/x.cnbak']
    expect(expiredBackups(all, prefix)).toEqual([])
  })
})

describe('nightly backup', () => {
  it('backs up both databases to dated keys, readable with the private key', async () => {
    await seedDirectory()
    const key = await operatorKey()
    const objects = new MemoryObjectStore()
    const { logger, events } = recordingLogger()
    const results = await new BackupService({
      objects,
      publicKey: key.publicKey,
      sources: [
        { name: 'directory', db: env.DB },
        { name: 'metrics', db: env.METRICS },
      ],
      clock: () => NOW,
      log: logger,
      dump: { pageSize: 2 },
      chunkSize: 128,
    }).run()
    expect(results.map((result) => [result.key, result.ok])).toEqual([
      ['d1/directory/2026/12/27.cnbak', true],
      ['d1/metrics/2026/12/27.cnbak', true],
    ])
    expect(events.filter((event) => event.event === 'backup_done')).toHaveLength(2)
    for (const [name, db] of [
      ['directory', env.DB],
      ['metrics', env.METRICS],
    ] as const) {
      const stored = objects.objects.get(`d1/${name}/2026/12/27.cnbak`)!
      expect(stored.contentType).toBe('application/octet-stream')
      const { plaintext, header } = await decryptBackup(stored.bytes, key)
      expect(header.database).toBe(name)
      await restore(env.RESTORE, new TextDecoder().decode(plaintext))
      expect(await snapshot(env.RESTORE)).toEqual(await snapshot(db))
    }
  })

  it('applies retention after a good upload and keeps old copies when the upload fails', async () => {
    const key = await operatorKey()
    const objects = new MemoryObjectStore()
    for (let i = 1; i <= 40; i++) {
      await objects.put(backupKey('directory', NOW - i * MS_PER_DAY), new Uint8Array(1), 'x')
    }
    const service = (store: MemoryObjectStore) =>
      new BackupService({
        objects: store,
        publicKey: key.publicKey,
        sources: [{ name: 'directory', db: env.DB }],
        clock: () => NOW,
        log: recordingLogger().logger,
      })

    const failing = Object.assign(new MemoryObjectStore(), {
      upload: async () => Promise.reject(new Error('storage down')),
    })
    for (const [k, v] of objects.objects) failing.objects.set(k, v)
    expect((await service(failing).run())[0]).toMatchObject({ ok: false, deleted: 0 })
    expect(failing.objects.size).toBe(40)

    const [result] = await service(objects).run()
    expect(result).toMatchObject({ ok: true })
    const left = await objects.list('d1/directory/')
    expect(left).toContain('d1/directory/2026/12/27.cnbak')
    expect(left).toContain('d1/directory/2026/12/01.cnbak')
    expect(left).toContain('d1/directory/2026/11/17.cnbak')
    expect(left.length).toBe(30 + 1)
    expect(result!.deleted).toBe(41 - left.length)
  })

  it('is skipped and logged when not configured, and the other jobs still run', async () => {
    const h = await createHarness()
    const { logger, events } = recordingLogger()
    await runScheduled('47 3 * * *', { ...h.deps, log: logger })
    expect(events).toEqual([
      { level: 'warn', event: 'backup_skipped', fields: { reason: 'not_configured' } },
    ])

    const broken = {
      ok: true as const,
      objects: Object.assign(new MemoryObjectStore(), {
        list: async () => Promise.reject(new Error('x')),
        upload: async () => Promise.reject(new Error('x')),
      }),
      publicKey: (await operatorKey()).publicKey,
      sources: [{ name: 'directory', db: env.DB }],
    }
    const all = recordingLogger()
    await runScheduled('manual', { ...h.deps, backups: broken, log: all.logger })
    expect(all.events.map((event) => event.event)).toEqual([
      'usage_rollup',
      'domain_recheck',
      'reconcile_skipped',
      'backup_failed',
    ])
  })

  it('reads its setup from the bindings', () => {
    const base = env as unknown as Bindings
    expect(backupSetup(base)).toEqual({ ok: false, reason: 'not_configured' })
    expect(backupSetup({ ...base, BACKUP_PUBLIC_KEY: 'short' })).toEqual({
      ok: false,
      reason: 'bad_public_key',
    })
    const good = backupSetup({
      ...base,
      BACKUP_PUBLIC_KEY: encodeBase64Url(new Uint8Array(32).fill(7)),
    })
    expect(good.ok && good.sources.map((source) => source.name)).toEqual(['directory', 'metrics'])
    expect(
      backupSetup({
        ...base,
        BACKUP_PUBLIC_KEY: encodeBase64Url(new Uint8Array(32)),
        STORAGE_BUCKET_BACKUPS: '',
      }),
    ).toEqual({ ok: false, reason: 'not_configured' })
  })
})

describe('S3 object store', () => {
  function fakeS3() {
    const calls: { method: string; url: URL; size: number }[] = []
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init)
      const url = new URL(request.url)
      const body = new Uint8Array(await request.arrayBuffer())
      calls.push({ method: request.method, url, size: body.length })
      if (request.method === 'POST' && url.searchParams.has('uploads')) {
        return new Response(
          '<InitiateMultipartUploadResult><UploadId>up&amp;1</UploadId></InitiateMultipartUploadResult>',
        )
      }
      if (request.method === 'PUT' && url.searchParams.has('partNumber')) {
        return new Response(null, { headers: { etag: `"p${url.searchParams.get('partNumber')}"` } })
      }
      if (request.method === 'GET' && url.searchParams.get('list-type') === '2') {
        const second = url.searchParams.get('continuation-token') === 'next'
        return new Response(
          second
            ? '<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>d1/b&amp;c</Key></Contents></ListBucketResult>'
            : '<ListBucketResult><IsTruncated>true</IsTruncated><Contents><Key>d1/a</Key></Contents><NextContinuationToken>next</NextContinuationToken></ListBucketResult>',
        )
      }
      return new Response('<CompleteMultipartUploadResult/>')
    }) as typeof globalThis.fetch
    const store = new S3ObjectStore({
      endpoint: 'https://s3.test',
      region: 'auto',
      bucket: 'backups',
      accessKeyId: 'test-access-key',
      secretAccessKey: 'test-secret-key',
      fetch,
      partSize: 10,
    })
    return { store, calls }
  }

  async function* parts(...sizes: number[]) {
    for (const size of sizes) yield new Uint8Array(size).fill(1)
  }

  it('uploads large streams in multipart parts', async () => {
    const { store, calls } = fakeS3()
    expect(await store.upload('d1/x.cnbak', parts(6, 6, 6, 3), 'application/octet-stream')).toBe(21)
    expect(calls.map((call) => `${call.method} ${call.url.search} ${call.size}`)).toEqual([
      'POST ?uploads 0',
      'PUT ?partNumber=1&uploadId=up%261 12',
      'PUT ?partNumber=2&uploadId=up%261 9',
      'POST ?uploadId=up%261 ' + calls[3]!.size,
    ])
  })

  it('uses one PUT for small streams', async () => {
    const { store, calls } = fakeS3()
    await store.upload('d1/x.cnbak', parts(3, 3), 'application/octet-stream')
    expect(calls.map((call) => `${call.method} ${call.url.pathname} ${call.size}`)).toEqual([
      'PUT /backups/d1/x.cnbak 6',
    ])
  })

  it('lists every page of keys', async () => {
    const { store } = fakeS3()
    expect(await store.list('d1/')).toEqual(['d1/a', 'd1/b&c'])
  })
})
