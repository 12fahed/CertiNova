import { LETTER_LANDSCAPE, box, font, text, verifyQr } from './elements.ts'
import { design, type Starter } from './types.ts'

const NAVY = '#1B2A4A'
const INK = '#2E2C28'
const MUTED = '#5F5B52'
const cx = LETTER_LANDSCAPE.width / 2

export const formalAchievement: Starter = {
  id: 'formal-achievement',
  name: 'Formal achievement',
  description: 'Navy frame, gold seal and two signatures. For awards and honours.',
  paper: LETTER_LANDSCAPE,
  template: new URL('./templates/formal-achievement.pdf', import.meta.url),
  createDocument: (templateSha256) =>
    design(
      LETTER_LANDSCAPE,
      templateSha256,
      [
        { key: 'name', label: 'Name', role: 'name', sample: 'Margaret Chen' },
        {
          key: 'achievement',
          label: 'Achievement',
          sample: 'outstanding contribution to the Community Mentorship Programme 2026',
        },
      ],
      [
        text(
          'heading',
          'Heading',
          box(150, 72, 492, 44),
          [{ text: 'Certificate of Achievement' }],
          { font: font('cinzel', 700), size: 28, color: NAVY, letterSpacing: 2 },
        ),
        text(
          'intro',
          'Presented to',
          box(cx - 200, 148, 400, 26),
          [{ text: 'This award is presented to' }],
          { font: font('cormorant-garamond', 500, true), size: 20, color: MUTED },
        ),
        text('name', 'Recipient name', box(120, 180, 552, 68), [{ field: 'name' }], {
          font: font('playfair-display', 700, true),
          size: 44,
          color: NAVY,
        }),
        text(
          'body',
          'Achievement',
          box(160, 268, 472, 54),
          [
            { text: 'in recognition of ' },
            { field: 'achievement', style: { font: { weight: 600 }, color: NAVY } },
          ],
          { font: font('eb-garamond'), size: 17, color: INK, lineHeight: 1.4 },
          { fit: 'wrap-shrink', minSize: 12, maxLines: 2, valign: 'top' },
        ),
        text(
          'date',
          'Issue date',
          box(cx - 150, 330, 300, 20),
          [{ text: 'Awarded on ' }, { system: 'issue-date' }],
          { font: font('eb-garamond'), size: 13, color: MUTED },
        ),
        ...[110, 502].flatMap((x, i) => [
          text(
            `signatory-${i + 1}`,
            `Signatory ${i + 1}`,
            box(x, 494, 180, 18),
            [{ text: 'Name of Signatory' }],
            { font: font('eb-garamond', 600), size: 13, color: INK },
          ),
          text(
            `designation-${i + 1}`,
            `Designation ${i + 1}`,
            box(x, 512, 180, 16),
            [{ text: 'Designation' }],
            { font: font('eb-garamond'), size: 11, color: MUTED },
          ),
        ]),
        verifyQr('qr', box(670, 56, 66, 66), NAVY, null),
        text('short-id', 'Certificate ID', box(653, 122, 100, 12), [{ system: 'short-id' }], {
          font: font('inter', 500),
          size: 7.5,
          color: MUTED,
          letterSpacing: 0.5,
        }),
      ],
    ),
}
