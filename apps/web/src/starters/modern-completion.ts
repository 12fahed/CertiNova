import { LETTER_LANDSCAPE, box, font, text, verifyQr } from './elements.ts'
import { design, type Starter } from './types.ts'

const TEAL = '#0F5257'
const INK = '#141413'
const MUTED = '#5E5D59'
const LEFT = 250
const WIDTH = 492

export const modernCompletion: Starter = {
  id: 'modern-completion',
  name: 'Modern completion',
  description: 'Clean sans-serif type with a bold colour band. For courses and bootcamps.',
  paper: LETTER_LANDSCAPE,
  template: new URL('./templates/modern-completion.pdf', import.meta.url),
  createDocument: (templateSha256) =>
    design(
      LETTER_LANDSCAPE,
      templateSha256,
      [
        { key: 'name', label: 'Name', role: 'name', sample: 'Daniel Okafor' },
        { key: 'course', label: 'Course', sample: 'Full-Stack Web Development' },
      ],
      [
        text(
          'heading',
          'Heading',
          box(LEFT, 132, WIDTH, 18),
          [{ text: 'Certificate of Completion' }],
          {
            font: font('montserrat', 600),
            size: 12,
            color: TEAL,
            letterSpacing: 3,
            transform: 'upper',
          },
          { align: 'left' },
        ),
        text(
          'intro',
          'Intro',
          box(LEFT, 186, WIDTH, 20),
          [{ text: 'This is to certify that' }],
          { font: font('inter'), size: 14, color: MUTED },
          { align: 'left' },
        ),
        text(
          'name',
          'Recipient name',
          box(LEFT, 214, WIDTH, 72),
          [{ field: 'name' }],
          { font: font('montserrat', 700), size: 44, color: INK },
          { align: 'left', minSize: 24 },
        ),
        text(
          'body',
          'Course',
          box(LEFT, 316, WIDTH, 52),
          [
            { text: 'has successfully completed ' },
            { field: 'course', style: { font: { weight: 600 }, color: INK } },
            { text: '.' },
          ],
          { font: font('inter'), size: 16, color: '#3D3D3A', lineHeight: 1.45 },
          { align: 'left', valign: 'top', fit: 'wrap-shrink', minSize: 11, maxLines: 2 },
        ),
        text(
          'date',
          'Issue date',
          box(LEFT, 384, WIDTH, 16),
          [{ text: 'Issued on ' }, { system: 'issue-date' }],
          { font: font('inter'), size: 11, color: MUTED },
          { align: 'left' },
        ),
        ...[LEFT, 500].flatMap((x, i) => [
          text(
            `signatory-${i + 1}`,
            `Signatory ${i + 1}`,
            box(x, 506, 180, 16),
            [{ text: 'Name of Signatory' }],
            { font: font('inter', 600), size: 11, color: INK },
            { align: 'left' },
          ),
          text(
            `designation-${i + 1}`,
            `Designation ${i + 1}`,
            box(x, 523, 180, 14),
            [{ text: 'Designation' }],
            { font: font('inter'), size: 10, color: MUTED },
            { align: 'left' },
          ),
        ]),
        verifyQr('qr', box(54, 452, 88, 88), INK, '#FFFFFF'),
        text(
          'short-id',
          'Certificate ID',
          box(48, 546, 100, 14),
          [{ text: 'ID ' }, { system: 'short-id' }],
          { font: font('inter', 500), size: 8.5, color: '#CFE3E4', letterSpacing: 0.5 },
        ),
      ],
    ),
}
