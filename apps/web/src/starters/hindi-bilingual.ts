import { A4_LANDSCAPE, box, font, text, verifyQr } from './elements.ts'
import { design, type Starter } from './types.ts'

const MAROON = '#7A1F2B'
const INK = '#2A211B'
const BODY = '#4A3F35'
const MUTED = '#7A6E62'
const DEVA = 'noto-serif-devanagari'
const cx = A4_LANDSCAPE.width / 2
const hi = { lang: 'hi' } as const

export const hindiBilingual: Starter = {
  id: 'hindi-bilingual',
  name: 'Hindi and English',
  description: 'A Devanagari heading and text with English lines below. For bilingual events.',
  paper: A4_LANDSCAPE,
  template: new URL('./templates/hindi-bilingual.pdf', import.meta.url),
  createDocument: (templateSha256) =>
    design(
      A4_LANDSCAPE,
      templateSha256,
      [
        { key: 'name', label: 'Name', role: 'name', sample: 'प्रिया शर्मा' },
        { key: 'event', label: 'Event', sample: 'राष्ट्रीय विज्ञान दिवस कार्यशाला' },
      ],
      [
        text(
          'heading',
          'Heading',
          box(cx - 250, 92, 500, 64),
          [{ text: 'प्रमाण पत्र' }],
          { font: font('rozha-one'), size: 46, color: MAROON },
          hi,
        ),
        text('subheading', 'Subheading', box(cx - 200, 158, 400, 18), [{ text: 'Certificate' }], {
          font: font('cinzel', 600),
          size: 12,
          color: '#A8641A',
          letterSpacing: 6,
        }),
        text(
          'intro',
          'Intro',
          box(cx - 250, 190, 500, 28),
          [{ text: 'यह प्रमाणित किया जाता है कि' }],
          { font: font(DEVA), size: 17, color: BODY },
          hi,
        ),
        text(
          'intro-en',
          'Intro (English)',
          box(cx - 250, 218, 500, 18),
          [{ text: 'This is to certify that' }],
          { font: font('lora', 400, true), size: 12, color: MUTED },
        ),
        text(
          'name',
          'Recipient name',
          box(140, 240, 561.89, 72),
          [{ field: 'name' }],
          { font: font(DEVA, 600), size: 40, color: INK, lineHeight: 1.4 },
          { minSize: 22, ...hi },
        ),
        text(
          'body',
          'Event',
          box(150, 324, 541.89, 56),
          [
            { text: 'ने ' },
            { field: 'event', style: { font: { weight: 600 }, color: MAROON } },
            { text: ' में सफलतापूर्वक भाग लिया।' },
          ],
          { font: font(DEVA), size: 17, color: BODY, lineHeight: 1.55 },
          { fit: 'wrap-shrink', minSize: 12, maxLines: 2, ...hi },
        ),
        text(
          'body-en',
          'Event (English)',
          box(150, 382, 541.89, 18),
          [{ text: 'has successfully participated in the above programme.' }],
          { font: font('lora', 400, true), size: 12, color: MUTED },
        ),
        text(
          'date',
          'Issue date',
          box(cx - 80, 464, 160, 22),
          [{ system: 'issue-date', format: 'dd/MM/yyyy' }],
          { font: font('lora'), size: 14, color: INK },
        ),
        text(
          'date-label',
          'Date label',
          box(cx - 80, 496, 160, 18),
          [{ text: 'दिनांक / Date' }],
          { font: font(DEVA), size: 11, color: MUTED },
          hi,
        ),
        text(
          'signatory',
          'Signatory',
          box(590, 496, 160, 18),
          [{ text: 'अधिकृत हस्ताक्षरकर्ता' }],
          { font: font(DEVA, 600), size: 11.5, color: INK },
          hi,
        ),
        text(
          'signatory-en',
          'Signatory (English)',
          box(590, 514, 160, 16),
          [{ text: 'Authorised Signatory' }],
          { font: font('lora'), size: 10, color: MUTED },
        ),
        verifyQr('qr', box(92, 420, 88, 88), INK, null),
        text(
          'short-id',
          'Certificate ID',
          box(98, 508, 160, 14),
          [{ text: 'ID ' }, { system: 'short-id' }],
          { font: font('inter', 500), size: 8.5, color: MUTED, letterSpacing: 0.5 },
          { align: 'left' },
        ),
      ],
    ),
}
