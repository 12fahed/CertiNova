import type {
  Background,
  DesignDocument,
  Element,
  Field,
  ImageElement,
  PhotoElement,
  QrElement,
  TextElement,
} from '../design/types.ts'
import type { RowValues } from '../runs/resolve.ts'
import { font, image, photo, qr, text } from '../testing/elements.ts'
import { LOGO, PHOTO_FILE, TEMPLATE } from './assets.ts'

export interface GoldenFixture {
  /** File name of the baseline, `<name>.png`. */
  readonly name: string
  readonly design: DesignDocument
  readonly row: RowValues
}

const FIELDS: Field[] = [
  { key: 'name', label: 'Name', role: 'name' },
  { key: 'course', label: 'Course' },
  { key: 'photo', label: 'Photo' },
]

const DEVANAGARI_NAMES = 'क्षत्रिय त्र्यंबक श्री कृष्ण मार्किट'

function fixture(
  name: string,
  size: { width: number; height: number },
  elements: Element[],
  row: RowValues = {},
  background: Background = { kind: 'color', color: '#FFFFFF' },
): GoldenFixture {
  return {
    name,
    design: {
      format: 'certinova.design',
      v: 1,
      page: { ...size, background },
      fields: FIELDS,
      elements,
    },
    row,
  }
}

function box(x: number, y: number, width: number, height: number) {
  return { x, y, width, height }
}

function devanagari(name: string, family: string, weight: number): GoldenFixture {
  return fixture(
    name,
    { width: 360, height: 72 },
    [
      text(
        { ...box(10, 10, 340, 52), runs: [{ field: 'name' }], valign: 'middle', lang: 'hi' },
        { font: font(family, weight), size: 28, lineHeight: 1.35 },
      ),
    ],
    { name: DEVANAGARI_NAMES },
  )
}

const rotated = (el: TextElement | ImageElement, rotation: number, opacity: number) => ({
  ...el,
  rotation,
  opacity,
})

export const FIXTURES: readonly GoldenFixture[] = [
  fixture(
    'latin-serif-shrink',
    { width: 320, height: 90 },
    [
      text(
        {
          ...box(16, 15, 288, 60),
          align: 'center',
          valign: 'middle',
          fit: 'shrink',
          minSize: 12,
        },
        { font: font('source-serif-4', 600), size: 40, color: '#2B2118' },
      ),
    ],
    { name: 'Maximilian Featherstonehaugh-Wellington' },
  ),
  devanagari('deva-noto-sans', 'noto-sans-devanagari', 400),
  devanagari('deva-tiro', 'tiro-devanagari-hindi', 400),
  devanagari('deva-mukta-bold', 'mukta', 700),
  fixture(
    'mixed-fallback',
    { width: 320, height: 72 },
    [
      text(
        { ...box(10, 11, 300, 50), valign: 'middle', lang: 'hi' },
        { font: font('inter'), size: 30 },
      ),
    ],
    { name: 'Priya प्रिया Sharma' },
  ),
  fixture(
    'wrap-mixed-runs',
    { width: 360, height: 130 },
    [
      text(
        {
          ...box(14, 10, 332, 80),
          align: 'center',
          fit: 'wrap',
          runs: [
            { text: 'Awarded to ' },
            { field: 'name', style: { color: '#B22222', font: { weight: 700 } } },
            { text: ' for completing ' },
            {
              field: 'course',
              style: { color: '#1C5D99', font: { family: 'bundled:eb-garamond' } },
            },
            { text: ' with distinction.' },
          ],
        },
        { font: font('noto-sans'), size: 18, lineHeight: 1.4 },
      ),
      text(
        {
          id: 'date',
          ...box(14, 96, 332, 24),
          align: 'center',
          runs: [{ text: 'Issued ' }, { system: 'issue-date', format: 'd MMMM yyyy' }],
        },
        { font: font('montserrat', 500), size: 12, letterSpacing: 1.5, transform: 'upper' },
      ),
    ],
    { name: 'Priya Sharma', course: 'Advanced Data Science' },
  ),
  fixture('rotation-opacity', { width: 300, height: 200 }, [
    rotated(image({ asset: LOGO, ...box(70, 50, 160, 100), fit: 'stretch' }), -12, 0.5),
    rotated(
      text(
        {
          id: 'stamp',
          ...box(40, 70, 220, 60),
          align: 'center',
          valign: 'middle',
          runs: [{ text: 'SAMPLE' }],
        },
        { font: font('inter', 800), size: 44, color: '#B22222' },
      ),
      30,
      0.5,
    ),
  ]),
  fixture(
    'images-and-photo',
    { width: 380, height: 150 },
    [
      image({ id: 'cover', asset: LOGO, ...box(10, 15, 110, 110), fit: 'cover' }),
      image({ id: 'contain', asset: LOGO, ...box(130, 15, 110, 110), fit: 'contain' }),
      photo({ ...box(255, 15, 110, 110), radius: 55 }) satisfies PhotoElement,
    ],
    { photo: PHOTO_FILE },
    { kind: 'color', color: '#F4F1EA' },
  ),
  fixture('qr-codes', { width: 330, height: 170 }, [
    qr({ ...box(5, 5, 160, 160) }) satisfies QrElement,
    qr({
      id: 'plain',
      kind: 'plain',
      runs: [{ text: 'CN-' }, { system: 'short-id' }],
      ...box(185, 20, 130, 130),
      dark: '#1D2B53',
      light: null,
    }),
  ]),
  fixture(
    'pdf-template',
    { width: 420, height: 220 },
    [
      text(
        { ...box(30, 80, 360, 50), align: 'center', valign: 'middle' },
        { font: font('playfair-display', 600), size: 32, color: '#1D2B53' },
      ),
    ],
    { name: 'Asha Kulkarni' },
    { kind: 'pdf', asset: TEMPLATE, page: 0 },
  ),
  fixture(
    'pdf-template-rotate-90',
    { width: 420, height: 220 },
    [
      text(
        { ...box(100, 80, 300, 50), align: 'center', valign: 'middle', lang: 'hi' },
        { font: font('noto-serif-devanagari', 500), size: 30, color: '#1D2B53' },
      ),
    ],
    { name: 'आशा कुलकर्णी' },
    { kind: 'pdf', asset: TEMPLATE, page: 1 },
  ),
  fixture(
    'marathi',
    { width: 360, height: 110 },
    [
      text(
        { ...box(10, 10, 340, 90), fit: 'wrap', lang: 'mr' },
        { font: font('noto-sans-devanagari', 500), size: 24, lineHeight: 1.4 },
      ),
    ],
    { name: 'प्रमाणपत्र: श्रीमती लक्ष्मी शेळके, आचार्‍य झाल्या' },
  ),
]
