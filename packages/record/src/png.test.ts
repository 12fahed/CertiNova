import { describe, expect, it } from 'vitest'
import { concatBytes, utf8Encode } from './bytes.ts'
import { crc32, embedInPng, extractFromPng } from './png.ts'
import { signRecord } from './sign.ts'
import { keyId, sampleRecord, signer } from './test-fixtures.ts'
import { buildVerifyUrl, verifyRecordUrl } from './url.ts'

const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(utf8Encode(type), 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

// 1×1 white greyscale PNG; IDAT is a zlib stream with one stored deflate block.
function tinyPng(...extra: Uint8Array[]): Uint8Array {
  const ihdr = Uint8Array.of(0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0)
  const idat = Uint8Array.of(
    0x78,
    0x01,
    0x01,
    0x02,
    0x00,
    0xfd,
    0xff,
    0x00,
    0xff,
    0x01,
    0x01,
    0x01,
    0x00,
  )
  return concatBytes(
    SIGNATURE,
    chunk('IHDR', ihdr),
    ...extra,
    chunk('IDAT', idat),
    chunk('IEND', new Uint8Array()),
  )
}

const signed = await signRecord(sampleRecord(), signer)
const url = buildVerifyUrl('https://verify.example', signed)

describe('PNG embedding', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(utf8Encode('IEND'))).toBe(0xae426082)
    expect(crc32(utf8Encode('123456789'))).toBe(0xcbf43926)
  })

  it('round-trips the verify URL and the record verifies', async () => {
    const png = embedInPng(tinyPng(), url)
    const extracted = extractFromPng(png)
    expect(extracted).toEqual({ ok: true, value: url })
    if (!extracted.ok) return
    const verified = await verifyRecordUrl(extracted.value, (id) =>
      id.every((byte, i) => byte === keyId[i]) ? signer.publicKey : undefined,
    )
    expect(verified).toEqual({ ok: true, value: sampleRecord() })
  })

  it('writes an uncompressed iTXt chunk right before the first IDAT', () => {
    const png = embedInPng(tinyPng(chunk('tEXt', utf8Encode('Comment\0hello'))), url)
    const text = new TextDecoder('latin1').decode(png)
    const itxt = text.indexOf('iTXtcertinova\0\0\0\0\0https://')
    expect(itxt).toBeGreaterThan(text.indexOf('tEXt'))
    expect(text.indexOf('IDAT')).toBe(itxt + 4 + 'certinova'.length + 5 + url.length + 4 + 4)
  })

  it('replaces an existing record instead of adding a second one', () => {
    const once = embedInPng(tinyPng(), 'https://verify.example/#old.value')
    const twice = embedInPng(once, url)
    expect(extractFromPng(twice)).toEqual({ ok: true, value: url })
    expect(twice.length).toBe(embedInPng(tinyPng(), url).length)
  })

  it('reports missing, duplicate and damaged data', () => {
    const itxt = (text: string, flag = 0) =>
      chunk(
        'iTXt',
        concatBytes(utf8Encode('certinova'), Uint8Array.of(0, flag, 0, 0, 0), utf8Encode(text)),
      )
    expect(extractFromPng(tinyPng())).toMatchObject({ code: 'embed_not_found' })
    expect(extractFromPng(tinyPng(itxt('a'), itxt('b')))).toMatchObject({ code: 'embed_multiple' })
    expect(extractFromPng(tinyPng(itxt('a', 1)))).toMatchObject({ code: 'embed_invalid' })
    expect(extractFromPng(utf8Encode('not a png'))).toMatchObject({ code: 'png_invalid' })
    expect(extractFromPng(tinyPng().subarray(0, 40))).toMatchObject({ code: 'png_invalid' })

    const corrupt = embedInPng(tinyPng(), url)
    corrupt[60] = corrupt[60]! ^ 0xff
    expect(extractFromPng(corrupt)).toMatchObject({ code: 'png_crc_mismatch' })
  })
})
