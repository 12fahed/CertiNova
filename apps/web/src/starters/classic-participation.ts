import { A4_LANDSCAPE, box, font, text, verifyQr } from './elements.ts'
import { design, type Starter } from './types.ts'

const INK = '#1F1E1D'
const MUTED = '#5E5D59'
const SERIF = 'source-serif-4'
const cx = A4_LANDSCAPE.width / 2

export const classicParticipation: Starter = {
  id: 'classic-participation',
  name: 'Classic participation',
  description: 'Ivory paper, gold border and a script name. For events, hackathons and talks.',
  paper: A4_LANDSCAPE,
  template: new URL('./templates/classic-participation.pdf', import.meta.url),
  createDocument: (templateSha256) =>
    design(
      A4_LANDSCAPE,
      templateSha256,
      [
        { key: 'name', label: 'Name', role: 'name', sample: 'Ananya Krishnan' },
        { key: 'event', label: 'Event', sample: 'Spring Hackathon 2027' },
      ],
      [
        text(
          'heading',
          'Heading',
          box(130, 104, 581.89, 44),
          [{ text: 'Certificate of Participation' }],
          { font: font('cinzel', 600), size: 28, color: '#7A5C2E', letterSpacing: 3 },
        ),
        text(
          'intro',
          'Presented to',
          box(170, 180, 501.89, 24),
          [{ text: 'This certificate is proudly presented to' }],
          { font: font(SERIF), size: 15, color: MUTED },
        ),
        text('name', 'Recipient name', box(140, 214, 561.89, 106), [{ field: 'name' }], {
          font: font('pinyon-script'),
          size: 58,
          color: INK,
        }),
        text(
          'body',
          'Event',
          box(150, 340, 541.89, 56),
          [
            { text: 'for actively taking part in ' },
            { field: 'event', style: { font: { weight: 600 }, color: INK } },
          ],
          { font: font(SERIF), size: 16, color: '#3D3D3A', lineHeight: 1.45 },
          { fit: 'wrap-shrink', minSize: 11, maxLines: 2, valign: 'top' },
        ),
        text('date', 'Issue date', box(cx - 80, 466, 160, 22), [{ system: 'issue-date' }], {
          font: font(SERIF),
          size: 13,
          color: INK,
        }),
        text('date-label', 'Date label', box(cx - 80, 498, 160, 16), [{ text: 'Date' }], {
          font: font(SERIF),
          size: 10,
          color: MUTED,
          letterSpacing: 1.5,
          transform: 'upper',
        }),
        text('signatory', 'Signatory', box(590, 498, 160, 18), [{ text: 'Name of Signatory' }], {
          font: font(SERIF, 600),
          size: 12,
          color: INK,
        }),
        text('designation', 'Designation', box(590, 516, 160, 16), [{ text: 'Designation' }], {
          font: font(SERIF),
          size: 10,
          color: MUTED,
        }),
        verifyQr('qr', box(98, 422, 88, 88), INK, null),
        text(
          'short-id',
          'Certificate ID',
          box(104, 510, 160, 14),
          [{ text: 'ID ' }, { system: 'short-id' }],
          { font: font('inter', 500), size: 8.5, color: MUTED, letterSpacing: 0.5 },
          { align: 'left' },
        ),
      ],
    ),
}
