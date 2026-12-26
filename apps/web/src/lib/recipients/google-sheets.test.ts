import { describe, expect, it, vi } from 'vitest'
import { csvUrls, fetchGoogleSheet, parseSheetsUrl, sheetUrl } from './google-sheets.ts'

const ID = '1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms'
const PUB = '2PACX-1vTiwooLV2whjCSVa49dJ99p_G3_qhqHHRqttMjYCJVfLXVdTgUSNJu5K0rpqmaHYF2k7Vofi3o7gW82'

describe('parseSheetsUrl', () => {
  it('reads share, edit and account links', () => {
    expect(parseSheetsUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit?usp=sharing`)).toEqual(
      {
        kind: 'doc',
        id: ID,
        gid: null,
      },
    )
    expect(parseSheetsUrl(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=123`)).toEqual({
      kind: 'doc',
      id: ID,
      gid: '123',
    })
    expect(
      parseSheetsUrl(`https://docs.google.com/spreadsheets/u/0/d/${ID}/edit?gid=9#gid=9`),
    ).toEqual({ kind: 'doc', id: ID, gid: '9' })
    expect(parseSheetsUrl(`docs.google.com/spreadsheets/d/${ID}`)).toEqual({
      kind: 'doc',
      id: ID,
      gid: null,
    })
    expect(parseSheetsUrl(`  ${ID}  `)).toEqual({ kind: 'doc', id: ID, gid: null })
    expect(parseSheetsUrl(`https://docs.google.com/spreadsheet/ccc?key=${ID}#gid=4`)).toEqual({
      kind: 'doc',
      id: ID,
      gid: '4',
    })
  })

  it('reads published-to-web links', () => {
    expect(
      parseSheetsUrl(`https://docs.google.com/spreadsheets/d/e/${PUB}/pubhtml?gid=55&single=true`),
    ).toEqual({ kind: 'published', id: PUB, gid: '55' })
    expect(
      parseSheetsUrl(`https://docs.google.com/spreadsheets/d/e/${PUB}/pub?output=csv`),
    ).toEqual({ kind: 'published', id: PUB, gid: null })
  })

  it('rejects other links', () => {
    expect(parseSheetsUrl('https://example.com/spreadsheets/d/abc')).toBeNull()
    expect(parseSheetsUrl(`https://docs.google.com/document/d/${ID}/edit`)).toBeNull()
    expect(parseSheetsUrl('not a link')).toBeNull()
  })

  it('builds export URLs and a clean link to keep', () => {
    expect(csvUrls({ kind: 'doc', id: ID, gid: '7' })).toEqual([
      `https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=7`,
      `https://docs.google.com/spreadsheets/d/${ID}/gviz/tq?tqx=out:csv&gid=7`,
    ])
    expect(csvUrls({ kind: 'published', id: PUB, gid: null })).toEqual([
      `https://docs.google.com/spreadsheets/d/e/${PUB}/pub?output=csv`,
    ])
    expect(sheetUrl({ kind: 'doc', id: ID, gid: '7' })).toBe(
      `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=7`,
    )
  })
})

const csv = (text: string, init: ResponseInit = {}) =>
  new Response(text, { status: 200, headers: { 'content-type': 'text/csv' }, ...init })
const html = (status: number) =>
  new Response('<!DOCTYPE html><html></html>', {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  })
const link = `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`

describe('fetchGoogleSheet', () => {
  it('reads the export CSV without cookies or referrer', async () => {
    const fetch = vi.fn(async () => csv('Name,Course\nप्रिया शर्मा,Data\n'))
    const { table, meta } = await fetchGoogleSheet(link, { fetch })
    expect(table.rows).toEqual([['प्रिया शर्मा', 'Data']])
    expect(meta).toMatchObject({
      source: 'sheet',
      url: `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(
      `https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=0`,
      expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' }),
    )
  })

  it('falls back to gviz when the export fails at the network level', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(csv('"Name","",""\n"Priya","",""\n'))
    const { table } = await fetchGoogleSheet(link, { fetch })
    expect(fetch.mock.calls[1]![0]).toContain('/gviz/tq?tqx=out:csv&gid=0')
    expect(table).toEqual({ columns: ['Name'], rows: [['Priya']] })
  })

  it('explains how to share a private sheet', async () => {
    const login = csv('<html>', { headers: { 'content-type': 'text/html' } })
    Object.defineProperty(login, 'url', { value: 'https://accounts.google.com/ServiceLogin?x=1' })
    for (const response of [html(401), html(403), html(200), login]) {
      await expect(
        fetchGoogleSheet(link, { fetch: async () => response.clone() }),
      ).rejects.toMatchObject({
        code: 'sheets-not-public',
        message: expect.stringContaining('Anyone with the link'),
      })
    }
    const blocked = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(fetchGoogleSheet(link, { fetch: blocked })).rejects.toMatchObject({
      code: 'sheets-not-public',
    })
    expect(blocked).toHaveBeenCalledTimes(2)
  })

  it('reports missing sheets and tabs, bad links and huge sheets', async () => {
    await expect(fetchGoogleSheet(link, { fetch: async () => html(404) })).rejects.toMatchObject({
      code: 'sheets-not-found',
    })
    await expect(fetchGoogleSheet(link, { fetch: async () => html(400) })).rejects.toMatchObject({
      code: 'sheets-not-found',
    })
    await expect(fetchGoogleSheet('https://example.com')).rejects.toMatchObject({
      code: 'sheets-url',
    })
    const huge = csv('x', { headers: { 'content-type': 'text/csv', 'content-length': '30000000' } })
    await expect(fetchGoogleSheet(link, { fetch: async () => huge })).rejects.toMatchObject({
      code: 'too-large',
    })
  })
})
