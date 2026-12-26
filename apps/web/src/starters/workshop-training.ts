import { A4_LANDSCAPE, box, font, text, verifyQr } from './elements.ts'
import { design, type Starter } from './types.ts'

const GREEN = '#2E7D5B'
const INK = '#1E2B24'
const MUTED = '#5F6B64'
const LEFT = 90
const WIDTH = 460
const CARD_X = 610
const CARD_W = 140

const label = (id: string, value: string, y: number) =>
  text(
    id,
    `${value} label`,
    box(CARD_X, y, CARD_W, 12),
    [{ text: value }],
    {
      font: font('raleway', 700),
      size: 8.5,
      color: MUTED,
      letterSpacing: 1.5,
      transform: 'upper',
    },
    { align: 'left' },
  )

export const workshopTraining: Starter = {
  id: 'workshop-training',
  name: 'Workshop and training',
  description: 'Course, hours, dates and location in a side card. For workshops and trainings.',
  paper: A4_LANDSCAPE,
  template: new URL('./templates/workshop-training.pdf', import.meta.url),
  createDocument: (templateSha256) =>
    design(
      A4_LANDSCAPE,
      templateSha256,
      [
        { key: 'name', label: 'Name', role: 'name', sample: 'Rahul Deshmukh' },
        { key: 'course', label: 'Course', sample: 'Applied Machine Learning with Python' },
        { key: 'hours', label: 'Hours', sample: '24' },
        { key: 'dates', label: 'Dates', sample: '12 to 14 March 2027' },
        { key: 'location', label: 'Location', sample: 'Pune' },
      ],
      [
        text(
          'heading',
          'Heading',
          box(LEFT, 128, WIDTH, 18),
          [{ text: 'Certificate of Training' }],
          {
            font: font('raleway', 700),
            size: 12,
            color: GREEN,
            letterSpacing: 3,
            transform: 'upper',
          },
          { align: 'left' },
        ),
        text(
          'intro',
          'Intro',
          box(LEFT, 182, WIDTH, 22),
          [{ text: 'This is to certify that' }],
          { font: font('lora', 400, true), size: 15, color: MUTED },
          { align: 'left' },
        ),
        text(
          'name',
          'Recipient name',
          box(LEFT, 208, WIDTH, 64),
          [{ field: 'name' }],
          { font: font('lora', 600), size: 40, color: INK },
          { align: 'left', minSize: 22 },
        ),
        text(
          'body',
          'Course',
          box(LEFT, 298, WIDTH, 72),
          [
            { text: 'has successfully completed ' },
            { field: 'hours', style: { font: { weight: 600 }, color: INK } },
            { text: ' hours of hands-on training in ' },
            { field: 'course', style: { font: { weight: 600 }, color: INK } },
            { text: '.' },
          ],
          { font: font('lora'), size: 15.5, color: '#3D3D3A', lineHeight: 1.5 },
          { align: 'left', valign: 'top', fit: 'wrap-shrink', minSize: 11, maxLines: 3 },
        ),
        ...[LEFT, 330].flatMap((x, i) => [
          text(
            `signatory-${i + 1}`,
            `Signatory ${i + 1}`,
            box(x, 484, 190, 16),
            [{ text: 'Name of Signatory' }],
            { font: font('raleway', 700), size: 11, color: INK },
            { align: 'left' },
          ),
          text(
            `designation-${i + 1}`,
            `Designation ${i + 1}`,
            box(x, 501, 190, 14),
            [{ text: i === 0 ? 'Lead Trainer' : 'Programme Director' }],
            { font: font('raleway'), size: 10, color: MUTED },
            { align: 'left' },
          ),
        ]),
        label('duration-label', 'Duration', 96),
        text(
          'duration',
          'Duration',
          box(CARD_X, 110, CARD_W, 24),
          [{ field: 'hours' }, { text: ' hours' }],
          { font: font('lora', 600), size: 16, color: INK },
          { align: 'left', minSize: 10 },
        ),
        label('dates-label', 'Dates', 162),
        text(
          'dates',
          'Dates',
          box(CARD_X, 176, CARD_W, 42),
          [{ field: 'dates' }],
          { font: font('lora', 600), size: 14, color: INK, lineHeight: 1.3 },
          { align: 'left', valign: 'top', fit: 'wrap-shrink', minSize: 10, maxLines: 2 },
        ),
        label('location-label', 'Location', 244),
        text(
          'location',
          'Location',
          box(CARD_X, 258, CARD_W, 24),
          [{ field: 'location' }],
          { font: font('lora', 600), size: 14, color: INK },
          { align: 'left', minSize: 9 },
        ),
        verifyQr('qr', box(CARD_X + 18, 318, 104, 104), INK, '#FFFFFF'),
        text(
          'short-id',
          'Certificate ID',
          box(CARD_X, 430, CARD_W, 14),
          [{ text: 'ID ' }, { system: 'short-id' }],
          { font: font('raleway', 600), size: 9, color: INK, letterSpacing: 0.5 },
        ),
        text(
          'date',
          'Issue date',
          box(CARD_X, 446, CARD_W, 14),
          [{ text: 'Issued ' }, { system: 'issue-date' }],
          { font: font('raleway'), size: 9, color: MUTED },
        ),
      ],
    ),
}
