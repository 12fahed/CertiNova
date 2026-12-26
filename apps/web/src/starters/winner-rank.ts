import { A4_LANDSCAPE, box, font, text, verifyQr } from './elements.ts'
import { design, type Starter } from './types.ts'

const NIGHT = '#101B33'
const GOLD = '#CFAE5E'
const CREAM = '#F5EBD0'
const SOFT = '#C8C0AC'
const MUTED = '#B5A47A'
const SERIF = 'cormorant-garamond'
const cx = A4_LANDSCAPE.width / 2

export const winnerRank: Starter = {
  id: 'winner-rank',
  name: 'Winner',
  description: 'Gold laurel on midnight blue, with the rank under the title. For competitions.',
  paper: A4_LANDSCAPE,
  template: new URL('./templates/winner-rank.pdf', import.meta.url),
  createDocument: (templateSha256) =>
    design(
      A4_LANDSCAPE,
      templateSha256,
      [
        { key: 'name', label: 'Name', role: 'name', sample: 'Arjun Mehta' },
        { key: 'rank', label: 'Rank', sample: 'First Place' },
        { key: 'event', label: 'Event', sample: 'the Inter-College Coding Championship 2027' },
      ],
      [
        text(
          'heading',
          'Heading',
          box(cx - 280, 158, 560, 40),
          [{ text: 'Certificate of Merit' }],
          { font: font('cinzel', 700), size: 26, color: GOLD, letterSpacing: 4 },
        ),
        text('rank', 'Rank', box(cx - 200, 200, 400, 22), [{ field: 'rank' }], {
          font: font('cinzel', 600),
          size: 14,
          color: CREAM,
          letterSpacing: 5,
        }),
        text(
          'intro',
          'Awarded to',
          box(cx - 200, 234, 400, 26),
          [{ text: 'is proudly awarded to' }],
          { font: font(SERIF, 500, true), size: 19, color: SOFT },
        ),
        text('name', 'Recipient name', box(140, 262, 561.89, 84), [{ field: 'name' }], {
          font: font('great-vibes'),
          size: 60,
          color: CREAM,
        }),
        text(
          'body',
          'Event',
          box(170, 364, 501.89, 54),
          [
            { text: 'for an outstanding performance in ' },
            { field: 'event', style: { font: { weight: 700 }, color: CREAM } },
          ],
          { font: font(SERIF, 500), size: 19, color: '#E4DCC8', lineHeight: 1.35 },
          { fit: 'wrap-shrink', minSize: 13, maxLines: 2, valign: 'top' },
        ),
        text('date', 'Issue date', box(cx - 80, 466, 160, 22), [{ system: 'issue-date' }], {
          font: font(SERIF, 600),
          size: 15,
          color: CREAM,
        }),
        text('date-label', 'Date label', box(cx - 80, 498, 160, 14), [{ text: 'Date' }], {
          font: font('cinzel', 600),
          size: 9,
          color: MUTED,
          letterSpacing: 2,
        }),
        text('signatory', 'Signatory', box(590, 497, 160, 18), [{ text: 'Name of Signatory' }], {
          font: font(SERIF, 600),
          size: 14,
          color: CREAM,
        }),
        text('designation', 'Designation', box(590, 515, 160, 16), [{ text: 'Designation' }], {
          font: font(SERIF, 500),
          size: 12,
          color: MUTED,
        }),
        verifyQr('qr', box(92, 430, 88, 88), NIGHT, CREAM),
        text('short-id', 'Certificate ID', box(92, 520, 88, 14), [{ system: 'short-id' }], {
          font: font('inter', 500),
          size: 8.5,
          color: MUTED,
          letterSpacing: 1,
        }),
      ],
    ),
}
