import { describe, expect, it } from 'vitest'
import { concatBytes, utf8Encode } from './bytes.ts'
import { buildXmpPacket, extractFromPdf } from './pdf.ts'

const URL_A = 'https://verify.example/#pmFr.jPxd'
const URL_B = 'https://verify.example/#other.sig'

const pdf = (...parts: string[]) => concatBytes(...parts.map((part) => utf8Encode(part)))
const stream = (xmp: string) =>
  `5 0 obj\n<< /Type /Metadata /Subtype /XML /Length ${utf8Encode(xmp).length} >>\nstream\n${xmp}\nendstream\nendobj\n`

describe('PDF extraction', () => {
  it('reads the URL from the XMP packet', () => {
    expect(extractFromPdf(pdf('%PDF-1.7\n', stream(buildXmpPacket(URL_A)), '%%EOF'))).toEqual({
      ok: true,
      value: URL_A,
    })
  })

  it('escapes and unescapes XML characters', () => {
    const odd = 'https://verify.example/#a&b<c>.d'
    expect(buildXmpPacket(odd)).toContain('a&#38;b&#60;c&#62;.d')
    expect(extractFromPdf(pdf(stream(buildXmpPacket(odd))))).toEqual({ ok: true, value: odd })
  })

  it.each([
    ['literal', `<< /Producer (x) /CertiNovaRecord (${URL_A}) >>`],
    ['literal with escapes', `<</CertiNovaRecord(https:\\/\\/verify.example/#pm\\106r.jPxd)>>`],
    ['line continuation', `<< /CertiNovaRecord (https://verify.\\\nexample/#pmFr.jPxd) >>`],
    [
      'hex',
      `<< /CertiNovaRecord <${Array.from(utf8Encode(URL_A), (b) => b.toString(16)).join('')}> >>`,
    ],
    [
      'UTF-16BE hex',
      `<< /CertiNovaRecord <FEFF${[...URL_A].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}> >>`,
    ],
  ])('reads the Info dictionary entry (%s)', (_, info) => {
    expect(extractFromPdf(pdf('%PDF-1.7\n', info))).toEqual({ ok: true, value: URL_A })
  })

  it('accepts identical copies and rejects conflicting ones', () => {
    const both = pdf(stream(buildXmpPacket(URL_A)), `<< /CertiNovaRecord (${URL_A}) >>`)
    expect(extractFromPdf(both)).toEqual({ ok: true, value: URL_A })
    const conflict = pdf(stream(buildXmpPacket(URL_A)), `<< /CertiNovaRecord (${URL_B}) >>`)
    expect(extractFromPdf(conflict)).toMatchObject({ ok: false, code: 'embed_multiple' })
  })

  it('ignores longer names that share the prefix', () => {
    expect(extractFromPdf(pdf(`<< /CertiNovaRecordX (${URL_A}) >>`))).toMatchObject({
      code: 'embed_not_found',
    })
  })

  it.each([
    ['nothing', '%PDF-1.7\n%%EOF', 'embed_not_found'],
    ['unterminated XMP', '<certinova:record>https://x', 'embed_invalid'],
    ['non-ASCII value', '<certinova:record>https://x/#é.b</certinova:record>', 'embed_invalid'],
    ['bad entity', '<certinova:record>a&b</certinova:record>', 'embed_invalid'],
    ['name with no string', '<< /CertiNovaRecord 12 >>', 'embed_invalid'],
    ['unterminated literal', '<< /CertiNovaRecord (abc', 'embed_invalid'],
  ])('reports %s', (_, body, code) => {
    expect(extractFromPdf(pdf(body))).toMatchObject({ ok: false, code })
  })
})
