import { A4_PORTRAIT, box, font, text, verifyQr } from './elements.ts'
import { design, type Starter } from './types.ts'

const INDIGO = '#2F3E6B'
const INK = '#1F1E1D'
const MUTED = '#6B6A66'
const LEFT = 56
const WIDTH = 483
const strong = { font: { weight: 600 }, color: INK }

export const internshipLetter: Starter = {
  id: 'internship-letter',
  name: 'Internship letter',
  description: 'A4 portrait letter with a letterhead and a full paragraph. For internships.',
  paper: A4_PORTRAIT,
  template: new URL('./templates/internship-letter.pdf', import.meta.url),
  createDocument: (templateSha256) =>
    design(
      A4_PORTRAIT,
      templateSha256,
      [
        { key: 'name', label: 'Name', role: 'name', sample: 'Sneha Kulkarni' },
        { key: 'role', label: 'Role', sample: 'Software Engineering Intern' },
        { key: 'department', label: 'Department', sample: 'Platform' },
        { key: 'start-date', label: 'Start date', sample: '6 January 2027' },
        { key: 'end-date', label: 'End date', sample: '30 June 2027' },
      ],
      [
        text(
          'organisation',
          'Organisation',
          box(LEFT, 54, 280, 26),
          [{ text: 'Organisation Name' }],
          { font: font('inter', 700), size: 18, color: INDIGO },
          { align: 'left' },
        ),
        text(
          'address',
          'Address',
          box(LEFT, 84, 280, 30),
          [{ text: 'Address line, City 000000\nwebsite.example · hello@website.example' }],
          { font: font('inter'), size: 9.5, color: MUTED, lineHeight: 1.45 },
          { align: 'left', valign: 'top', fit: 'wrap-shrink', minSize: 7 },
        ),
        text(
          'reference',
          'Reference',
          box(339, 58, 200, 16),
          [{ text: 'Ref. ' }, { system: 'short-id' }],
          { font: font('inter'), size: 10, color: '#3D3D3A' },
          { align: 'right' },
        ),
        text(
          'date',
          'Issue date',
          box(339, 76, 200, 16),
          [{ text: 'Date: ' }, { system: 'issue-date' }],
          { font: font('inter'), size: 10, color: '#3D3D3A' },
          { align: 'right' },
        ),
        text(
          'heading',
          'Heading',
          box(LEFT, 172, WIDTH, 38),
          [{ text: 'Internship Certificate' }],
          { font: font('source-serif-4', 600), size: 26, color: INK },
        ),
        text(
          'subheading',
          'Subheading',
          box(LEFT, 214, WIDTH, 14),
          [{ text: 'To whom it may concern' }],
          {
            font: font('inter', 600),
            size: 9.5,
            color: MUTED,
            letterSpacing: 2.5,
            transform: 'upper',
          },
        ),
        text(
          'body',
          'Letter',
          box(LEFT, 266, WIDTH, 310),
          [
            { text: 'This is to certify that ' },
            { field: 'name', style: strong },
            { text: ' has successfully completed an internship with our organisation as a ' },
            { field: 'role', style: strong },
            { text: ' in the ' },
            { field: 'department' },
            { text: ' team, from ' },
            { field: 'start-date' },
            { text: ' to ' },
            { field: 'end-date' },
            {
              text:
                '.\n\nDuring the internship, they worked on live projects, learned quickly and ' +
                'contributed with sincerity and care. Their conduct throughout was professional, ' +
                'and they were a valued member of the team.\n\nWe wish ',
            },
            { field: 'name' },
            { text: ' every success in the years ahead.' },
          ],
          { font: font('source-serif-4'), size: 13, color: '#2B2A27', lineHeight: 1.65 },
          { align: 'left', valign: 'top', fit: 'wrap-shrink', minSize: 10 },
        ),
        text(
          'closing',
          'Closing',
          box(LEFT, 608, 280, 18),
          [{ text: 'For Organisation Name' }],
          { font: font('source-serif-4', 600), size: 12.5, color: INK },
          { align: 'left' },
        ),
        text(
          'signatory',
          'Signatory',
          box(LEFT, 706, 220, 16),
          [{ text: 'Name of Signatory' }],
          { font: font('inter', 600), size: 11, color: INK },
          { align: 'left' },
        ),
        text(
          'designation',
          'Designation',
          box(LEFT, 723, 220, 14),
          [{ text: 'Designation' }],
          { font: font('inter'), size: 10, color: MUTED },
          { align: 'left' },
        ),
        verifyQr('qr', box(451, 628, 88, 88), INK, null),
        text(
          'verify-hint',
          'Verify hint',
          box(431, 718, 108, 12),
          [{ text: 'Scan to verify' }],
          { font: font('inter'), size: 8.5, color: MUTED },
          { align: 'right' },
        ),
      ],
    ),
}
