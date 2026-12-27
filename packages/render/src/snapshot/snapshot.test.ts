import { describe, expect, it } from 'vitest'
import { computeDesignHash, decodeCbor, encodeCbor } from '@certinova/record'
import type { DesignDocument } from '../design/types.ts'
import { design } from '../testing/fixtures.ts'
import { font, image, photo, text } from '../testing/elements.ts'
import { canonicalJson } from './canonical-json.ts'
import {
  SNAPSHOT_MAGIC,
  SNAPSHOT_VERSION,
  buildSnapshot,
  readSnapshot,
  type SnapshotAsset,
} from './snapshot.ts'
import { snapshotAssetKeys } from './keys.ts'

async function hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function fixture() {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])
  const pdf = new TextEncoder().encode('%PDF-1.7 template')
  const ttf = new Uint8Array([0, 1, 0, 0, 9, 9])
  const store = new Map<string, SnapshotAsset>([
    [await hex(png), { bytes: png, mime: 'image/png' }],
    [await hex(pdf), { bytes: pdf, mime: 'application/pdf' }],
    [await hex(ttf), { bytes: ttf, mime: 'font/ttf' }],
  ])
  const [logo, template, uploaded] = [...store.keys()] as [string, string, string]
  const doc: DesignDocument = {
    ...design([
      image({ asset: logo }),
      text({}, { font: font(`asset:${uploaded}`) }),
      text({ id: 't2', runs: [{ text: 'Awarded' }] }, { font: font('noto-sans', 700) }),
      photo(),
    ]),
    page: { width: 841.89, height: 595.28, background: { kind: 'pdf', asset: template, page: 0 } },
  }
  return { doc, store, logo, template, uploaded }
}

const reader = (store: Map<string, SnapshotAsset>) => async (key: string) => store.get(key)

describe('snapshotAssetKeys', () => {
  it('lists the template, images and uploaded fonts, never photos or bundled fonts', async () => {
    const { doc, logo, template, uploaded } = await fixture()
    const keys = snapshotAssetKeys(doc)
    expect(keys.fonts).toEqual([uploaded])
    expect(keys.images).toEqual([logo, template].sort())
  })

  it('skips hidden elements', async () => {
    const { doc } = await fixture()
    const hidden = { ...doc, elements: doc.elements.map((e) => ({ ...e, hidden: true })) }
    expect(snapshotAssetKeys(hidden).fonts).toEqual([])
  })
})

describe('buildSnapshot', () => {
  it('starts with the magic and version', async () => {
    const { doc, store } = await fixture()
    const bytes = await buildSnapshot(doc, reader(store))
    expect(new TextDecoder().decode(bytes.subarray(0, 6))).toBe(SNAPSHOT_MAGIC)
    expect(bytes[6]).toBe(SNAPSHOT_VERSION)
  })

  it('gives the same bytes and hash for the same design, whatever the key order', async () => {
    const { doc, store } = await fixture()
    const reordered = JSON.parse(
      JSON.stringify(
        doc,
        Object.keys(doc)
          .reverse()
          .concat(...collectKeys(doc)),
      ),
    ) as DesignDocument
    const reversed = new Map([...store].reverse())
    const a = await buildSnapshot(doc, reader(store))
    const b = await buildSnapshot(reordered, reader(reversed))
    expect(b).toEqual(a)
    expect(computeDesignHash(b)).toEqual(computeDesignHash(a))
  })

  it('changes when the design changes', async () => {
    const { doc, store } = await fixture()
    const a = await buildSnapshot(doc, reader(store))
    const b = await buildSnapshot({ ...doc, fields: doc.fields.slice() }, reader(store))
    const c = await buildSnapshot({ ...doc, page: { ...doc.page, width: 842 } }, reader(store))
    expect(b).toEqual(a)
    expect(c).not.toEqual(a)
  })

  it('refuses a missing asset or bytes that do not match the hash', async () => {
    const { doc, store, logo } = await fixture()
    const missing = new Map(store)
    missing.delete(logo)
    await expect(buildSnapshot(doc, reader(missing))).rejects.toMatchObject({
      code: 'asset_missing',
    })
    const wrong = new Map(store)
    wrong.set(logo, { bytes: new Uint8Array([1]), mime: 'image/png' })
    await expect(buildSnapshot(doc, reader(wrong))).rejects.toMatchObject({
      code: 'snapshot_asset_mismatch',
    })
  })

  it('carries no photo bytes', async () => {
    const { doc, store } = await fixture()
    const read = await readSnapshot(await buildSnapshot(doc, reader(store)))
    expect(read.ok && [...read.value.assets.keys()].sort()).toEqual([...store.keys()].sort())
  })
})

describe('readSnapshot', () => {
  it('round-trips the design and assets', async () => {
    const { doc, store } = await fixture()
    const bytes = await buildSnapshot(doc, reader(store))
    const read = await readSnapshot(bytes)
    if (!read.ok) throw new Error(read.message)
    expect(read.value.design).toEqual(doc)
    for (const [key, asset] of store) expect(read.value.assets.get(key)).toEqual(asset)
    expect(await buildSnapshot(read.value.design, reader(new Map(read.value.assets)))).toEqual(
      bytes,
    )
  })

  it('refuses other files, versions and broken bodies', async () => {
    const { doc, store } = await fixture()
    const bytes = await buildSnapshot(doc, reader(store))
    expect(await readSnapshot(new Uint8Array([1, 2, 3]))).toMatchObject({
      code: 'snapshot_invalid',
    })
    const later = bytes.slice()
    later[6] = 2
    expect(await readSnapshot(later)).toMatchObject({ code: 'snapshot_unsupported_version' })
    expect(await readSnapshot(bytes.subarray(0, bytes.length - 1))).toMatchObject({
      code: 'snapshot_invalid',
    })
  })

  it('refuses non-canonical JSON, tampered assets and missing assets', async () => {
    const { doc, store, logo } = await fixture()
    const bytes = await buildSnapshot(doc, reader(store))
    const body = decodeCbor(bytes.subarray(7), { maxDepth: 3 }) as Map<string, unknown>
    const rebuild = (next: Map<string, unknown>) => {
      const encoded = encodeCbor(next as never)
      const out = new Uint8Array(7 + encoded.length)
      out.set(bytes.subarray(0, 7))
      out.set(encoded, 7)
      return out
    }

    const pretty = new Map(body)
    pretty.set('d', new TextEncoder().encode(JSON.stringify(doc, null, 2)))
    expect(await readSnapshot(rebuild(pretty))).toMatchObject({ code: 'snapshot_invalid' })

    const assets = new Map(body.get('a') as Map<string, Map<string, unknown>>)
    assets.set(
      logo,
      new Map<string, unknown>([
        ['b', new Uint8Array([7])],
        ['m', 'image/png'],
      ]),
    )
    expect(await readSnapshot(rebuild(new Map(body).set('a', assets)))).toMatchObject({
      code: 'snapshot_asset_mismatch',
    })

    const fewer = new Map(body.get('a') as Map<string, unknown>)
    fewer.delete(logo)
    expect(await readSnapshot(rebuild(new Map(body).set('a', fewer)))).toMatchObject({
      code: 'asset_missing',
    })
  })
})

describe('canonicalJson', () => {
  it('sorts keys and drops undefined', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: undefined }], e: 'x' })).toBe(
      '{"a":[{"d":2}],"b":1,"e":"x"}',
    )
  })
})

function collectKeys(value: unknown, out = new Set<string>()): string[] {
  if (Array.isArray(value)) value.forEach((item) => collectKeys(item, out))
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value).reverse()) {
      out.add(key)
      collectKeys(item, out)
    }
  }
  return [...out]
}
