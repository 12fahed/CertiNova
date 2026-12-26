import { LETTER_LANDSCAPE, box, font, photo, text, verifyQr } from './elements.ts'
import { design, type Starter } from './types.ts'

const INK = '#141413'
const MUTED = '#6B6A66'
const LEFT = 362
const WIDTH = 380

export const minimalPhoto: Starter = {
  id: 'minimal-photo',
  name: 'Minimal with photo',
  description: 'Black on white with a round photo of each recipient. For cohorts and members.',
  paper: LETTER_LANDSCAPE,
  template: new URL('./templates/minimal-photo.pdf', import.meta.url),
  createDocument: (templateSha256) =>
    design(
      LETTER_LANDSCAPE,
      templateSha256,
      [
        { key: 'name', label: 'Name', role: 'name', sample: 'Leila Haddad' },
        { key: 'photo', label: 'Photo file', sample: 'leila-haddad.jpg' },
        { key: 'programme', label: 'Programme', sample: 'the Product Design Fellowship' },
        { key: 'cohort', label: 'Cohort', sample: 'Cohort 4' },
      ],
      [
        photo('photo', 'photo', box(116, 210, 160, 160), 80),
        text('short-id', 'Certificate ID', box(116, 392, 160, 14), [{ system: 'short-id' }], {
          font: font('inter', 500),
          size: 9,
          color: MUTED,
          letterSpacing: 1.5,
        }),
        text(
          'heading',
          'Heading',
          box(LEFT, 160, WIDTH, 16),
          [{ text: 'Certificate of Completion' }],
          {
            font: font('inter', 600),
            size: 10.5,
            color: INK,
            letterSpacing: 4,
            transform: 'upper',
          },
          { align: 'left' },
        ),
        text(
          'name',
          'Recipient name',
          box(LEFT, 184, WIDTH, 64),
          [{ field: 'name' }],
          { font: font('inter', 600), size: 40, color: INK, letterSpacing: -0.5 },
          { align: 'left', minSize: 20 },
        ),
        text(
          'body',
          'Programme',
          box(LEFT, 258, WIDTH, 50),
          [
            { text: 'has completed ' },
            { field: 'programme', style: { font: { weight: 600 }, color: INK } },
            { text: ' as part of ' },
            { field: 'cohort' },
            { text: '.' },
          ],
          { font: font('inter'), size: 15, color: '#3D3D3A', lineHeight: 1.5 },
          { align: 'left', valign: 'top', fit: 'wrap-shrink', minSize: 10, maxLines: 2 },
        ),
        text(
          'date',
          'Issue date',
          box(LEFT, 324, WIDTH, 16),
          [{ text: 'Issued ' }, { system: 'issue-date' }],
          { font: font('inter'), size: 10.5, color: MUTED },
          { align: 'left' },
        ),
        verifyQr('qr', box(LEFT - 6, 404, 88, 88), INK, null),
        text(
          'signatory',
          'Signatory',
          box(520, 486, 200, 16),
          [{ text: 'Name of Signatory' }],
          { font: font('inter', 600), size: 11, color: INK },
          { align: 'left' },
        ),
        text(
          'designation',
          'Designation',
          box(520, 503, 200, 14),
          [{ text: 'Designation' }],
          { font: font('inter'), size: 10, color: MUTED },
          { align: 'left' },
        ),
      ],
    ),
}
