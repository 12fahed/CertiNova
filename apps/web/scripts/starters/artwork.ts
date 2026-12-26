import type { PDFPage } from 'pdf-lib'
import {
  Path,
  chain,
  draw,
  leaf,
  ornamentRule,
  rotate,
  scale,
  star,
  translate,
  type Matrix,
} from './draw.ts'

export const A4_LANDSCAPE = [841.89, 595.28] as const
export const A4_PORTRAIT = [595.28, 841.89] as const
export const LETTER_LANDSCAPE = [792, 612] as const

export interface Artwork {
  /** File name in src/starters/templates. */
  file: string
  size: readonly [number, number]
  paint(page: PDFPage): void
}

function background(page: PDFPage, colour: string): void {
  draw(page, new Path().rect(0, 0, page.getWidth(), page.getHeight()), { fill: colour })
}

function frame(page: PDFPage, inset: number, colour: string, width: number): void {
  const w = page.getWidth()
  const h = page.getHeight()
  draw(page, new Path().rect(inset, inset, w - inset * 2, h - inset * 2), {
    stroke: colour,
    width,
  })
}

/** One matrix per corner that maps a top-left corner motif to that corner. */
function corners(page: PDFPage, inset: number): Matrix[] {
  const w = page.getWidth()
  const h = page.getHeight()
  return [
    translate(inset, inset),
    chain(scale(-1, 1), translate(w - inset, inset)),
    chain(scale(1, -1), translate(inset, h - inset)),
    chain(scale(-1, -1), translate(w - inset, h - inset)),
  ]
}

function hairline(page: PDFPage, x1: number, x2: number, y: number, colour: string, width = 0.6) {
  draw(page, new Path().move(x1, y).line(x2, y), { stroke: colour, width })
}

const classic: Artwork = {
  file: 'classic-participation.pdf',
  size: A4_LANDSCAPE,
  paint(page) {
    const gold = '#B8955A'
    const cx = page.getWidth() / 2
    background(page, '#FBF8F1')
    frame(page, 22, gold, 1.6)
    frame(page, 30, gold, 0.6)
    for (const m of corners(page, 30)) {
      const scroll = (p: Path) =>
        p
          .move(8, 56)
          .curve(8, 28, 28, 8, 56, 8)
          .curve(66, 8, 70, 16, 64, 20)
          .curve(59, 23, 54, 18, 58, 14)
          .move(8, 56)
          .curve(8, 66, 16, 70, 20, 64)
          .curve(23, 59, 18, 54, 14, 58)
      draw(page, scroll(new Path(m)), { stroke: gold, width: 0.9, round: true })
      draw(page, new Path(m).move(16, 40).curve(16, 26, 26, 16, 40, 16), {
        stroke: gold,
        width: 0.5,
      })
      draw(
        page,
        new Path(m)
          .polygon([
            [22, 14],
            [30, 22],
            [22, 30],
            [14, 22],
          ])
          .circle(40, 16, 1.5)
          .circle(16, 40, 1.5),
        { fill: gold },
      )
    }
    ornamentRule(page, cx, 160, 96, gold)
    hairline(page, cx - 170, cx + 170, 326, gold)
    hairline(page, cx - 80, cx + 80, 492, '#8C8577')
    hairline(page, 590, 750, 492, '#8C8577')
  },
}

const modern: Artwork = {
  file: 'modern-completion.pdf',
  size: LETTER_LANDSCAPE,
  paint(page) {
    const teal = '#0F5257'
    const band = 196
    const h = page.getHeight()
    const w = page.getWidth()
    background(page, '#FFFFFF')
    draw(page, new Path().rect(0, 0, band, h), { fill: teal })
    const stripes = new Path()
    for (let k = 12; k < band + h; k += 12) {
      const x1 = Math.max(0, k - h)
      const x2 = Math.min(band, k)
      stripes.move(x1, k - x1).line(x2, k - x2)
    }
    draw(page, stripes, { stroke: '#FFFFFF', width: 0.8, opacity: 0.07 })
    draw(page, new Path().rect(band, 0, 8, h), { fill: '#EE6C4D' })
    for (const r of [64, 86, 108]) {
      draw(page, new Path().arc(w, 0, r, 90, 180), { stroke: teal, width: 1, opacity: 0.18 })
    }
    draw(page, new Path().rect(250, 116, 40, 4), { fill: '#EE6C4D' })
    hairline(page, 250, 742, 298, '#D9D7CF', 0.8)
    hairline(page, 250, 430, 500, '#8A8880')
    hairline(page, 500, 680, 500, '#8A8880')
  },
}

function sineSide(path: Path, length: number, amplitude: number, period: number, phase: number) {
  const step = 2
  for (let x = 0; x <= length; x += step) {
    const y = amplitude * Math.sin(((x / period) * 2 + phase) * Math.PI)
    if (x === 0) path.move(x, y)
    else path.line(x, y)
  }
}

const formal: Artwork = {
  file: 'formal-achievement.pdf',
  size: LETTER_LANDSCAPE,
  paint(page) {
    const navy = '#1B2A4A'
    const gold = '#C9A54C'
    const paper = '#FFFDF7'
    const w = page.getWidth()
    const h = page.getHeight()
    const cx = w / 2
    background(page, paper)
    frame(page, 24, navy, 16)
    const sides: [Matrix, number][] = [
      [translate(24, 24), w - 48],
      [chain(rotate(90), translate(w - 24, 24)), h - 48],
      [chain(rotate(180), translate(w - 24, h - 24)), w - 48],
      [chain(rotate(270), translate(24, h - 24)), h - 48],
    ]
    for (const [m, length] of sides) {
      for (const phase of [0, 1]) {
        const wave = new Path(m)
        sineSide(wave, length, 4, 18, phase)
        draw(page, wave, { stroke: gold, width: 0.5 })
      }
    }
    for (const m of corners(page, 24)) {
      draw(
        page,
        new Path(m).polygon([
          [0, -11],
          [11, 0],
          [0, 11],
          [-11, 0],
        ]),
        { fill: gold },
      )
      draw(page, new Path(m).circle(0, 0, 3), { fill: navy })
    }
    frame(page, 40, gold, 1)
    frame(page, 44, gold, 0.4)
    ornamentRule(page, cx, 132, 110, gold)
    hairline(page, cx - 160, cx + 160, 256, gold)

    const sy = 466
    for (const side of [-1, 1]) {
      const m = chain(scale(side, 1), translate(cx, 0))
      draw(
        page,
        new Path(m).polygon([
          [6, sy + 10],
          [30, sy + 78],
          [21, sy + 72],
          [13, sy + 84],
          [-8, sy + 20],
        ]),
        { fill: navy },
      )
    }
    const scallop = new Path()
    const lobes = 30
    for (let i = 0; i <= lobes * 6; i++) {
      const a = (i / (lobes * 6)) * Math.PI * 2
      const r = 42 + 2.6 * Math.cos(a * lobes)
      const x = cx + r * Math.cos(a)
      const y = sy + r * Math.sin(a)
      if (i === 0) scallop.move(x, y)
      else scallop.line(x, y)
    }
    draw(page, scallop.close(), { fill: gold })
    draw(page, new Path().circle(cx, sy, 34), { stroke: paper, width: 1.2 })
    draw(page, new Path().circle(cx, sy, 30), { stroke: paper, width: 0.5 })
    draw(page, star(new Path(), cx, sy + 1, 17), { fill: paper })
    hairline(page, 110, 290, 488, '#8C8577')
    hairline(page, w - 290, w - 110, 488, '#8C8577')
  },
}

const workshop: Artwork = {
  file: 'workshop-training.pdf',
  size: A4_LANDSCAPE,
  paint(page) {
    const green = '#2E7D5B'
    const amber = '#E8A93B'
    const w = page.getWidth()
    const h = page.getHeight()
    background(page, '#FFFFFF')
    draw(page, new Path().move(0, 0).line(70, 0).arc(0, 0, 70, 0, 90, false).close(), {
      fill: green,
    })
    draw(page, new Path().arc(0, 0, 84, 0, 90), { stroke: amber, width: 3 })
    draw(page, new Path().arc(0, 0, 97, 0, 90), { stroke: green, width: 1, opacity: 0.35 })
    draw(
      page,
      new Path()
        .move(w, h)
        .line(w - 52, h)
        .arc(w, h, 52, 180, 270, false)
        .close(),
      {
        fill: amber,
      },
    )
    draw(page, new Path().arc(w, h, 64, 180, 270), { stroke: green, width: 3 })
    draw(page, new Path().arc(w, h, 76, 180, 270), { stroke: amber, width: 1, opacity: 0.5 })

    draw(page, new Path().roundRect(590, 70, 180, 435, 10), { fill: '#F1F6F3' })
    for (const y of [146, 228, 294]) hairline(page, 610, 750, y, '#D3E2D9')
    draw(page, new Path().rect(90, 280, 56, 3), { fill: amber })
    hairline(page, 90, 280, 478, '#8A8880')
    hairline(page, 330, 520, 478, '#8A8880')
  },
}

const internship: Artwork = {
  file: 'internship-letter.pdf',
  size: A4_PORTRAIT,
  paint(page) {
    const indigo = '#2F3E6B'
    const w = page.getWidth()
    const h = page.getHeight()
    background(page, '#FFFFFF')
    draw(page, new Path().rect(0, 0, w, 8), { fill: indigo })
    draw(page, new Path().rect(0, 8, w, 2), { fill: '#C9A54C' })
    hairline(page, 56, w - 56, 128, '#C8CBD6')
    hairline(page, 56, w - 56, 786, '#C8CBD6')
    draw(page, new Path().rect(0, h - 8, w, 8), { fill: indigo })
    hairline(page, 56, 236, 700, '#8A8880')
  },
}

const hindi: Artwork = {
  file: 'hindi-bilingual.pdf',
  size: A4_LANDSCAPE,
  paint(page) {
    const maroon = '#7A1F2B'
    const marigold = '#D9932B'
    const cx = page.getWidth() / 2
    background(page, '#FFF8EC')
    frame(page, 20, maroon, 2.4)
    frame(page, 27, marigold, 0.8)
    for (const m of corners(page, 27)) {
      for (const [first, length, fill] of [
        [0, 40, marigold],
        [1, 28, maroon],
      ] as const) {
        for (let i = first; i < 7; i += 2) {
          const petal = new Path(chain(rotate(9 + i * 12), translate(4, 4), m))
          draw(page, leaf(petal, length, 9), { fill })
        }
      }
      draw(page, new Path(m).move(0, 0).line(14, 0).arc(0, 0, 14, 0, 90, false).close(), {
        fill: maroon,
      })
      draw(page, new Path(m).arc(0, 0, 48, 0, 90), { stroke: maroon, width: 0.6 })
      for (let i = 1; i <= 5; i++) {
        const a = (i * 15 * Math.PI) / 180
        draw(page, new Path(m).circle(54 * Math.cos(a), 54 * Math.sin(a), 1.3), { fill: maroon })
      }
    }
    const base = 82
    const petals: [number, number, string][] = [
      [-90, 30, maroon],
      [-62, 26, marigold],
      [-118, 26, marigold],
      [-36, 20, maroon],
      [-144, 20, maroon],
    ]
    for (const [angle, length, colour] of petals) {
      draw(page, leaf(new Path(chain(rotate(angle), translate(cx, base))), length, 11), {
        fill: colour,
      })
    }
    draw(page, new Path().circle(cx, base + 5, 2), { fill: maroon })
    for (const side of [-1, 1]) {
      const m = chain(scale(side, 1), translate(cx, 0))
      draw(page, new Path(m).move(36, base - 4).line(150, base - 4), {
        stroke: marigold,
        width: 0.8,
      })
      draw(page, new Path(m).circle(155, base - 4, 1.8), { fill: maroon })
    }
    hairline(page, cx - 170, cx + 170, 318, marigold, 0.8)
    hairline(page, cx - 80, cx + 80, 490, '#8C7B6B')
    hairline(page, 590, 750, 490, '#8C7B6B')
  },
}

const minimal: Artwork = {
  file: 'minimal-photo.pdf',
  size: LETTER_LANDSCAPE,
  paint(page) {
    const ink = '#141413'
    background(page, '#FFFFFF')
    frame(page, 28, ink, 0.6)
    draw(page, new Path().circle(196, 290, 80), { fill: '#EFEEEA' })
    draw(page, new Path().circle(196, 290, 87), { stroke: ink, width: 0.8 })
    draw(page, new Path().move(322, 196).line(322, 384), { stroke: '#D6D4CC', width: 0.6 })
    draw(page, new Path().rect(362, 136, 10, 10), { fill: ink })
    hairline(page, 520, 720, 480, ink, 0.5)
  },
}

function laurel(page: PDFPage, cx: number, cy: number, colour: string): void {
  const r = 50
  for (const side of [1, -1]) {
    const m = chain(translate(-cx, 0), scale(side, 1), translate(cx, 0))
    draw(page, new Path(m).arc(cx, cy, r, 100, 212), { stroke: colour, width: 1.2 })
    for (let a = 106; a <= 212; a += 12) {
      const rad = (a * Math.PI) / 180
      const x = cx + r * Math.cos(rad)
      const y = cy + r * Math.sin(rad)
      for (const lean of [-38, 38]) {
        const leafM = chain(rotate(a + 90 + lean), translate(x, y), m)
        draw(page, leaf(new Path(leafM), 15, 6), { fill: colour })
      }
    }
  }
}

const winner: Artwork = {
  file: 'winner-rank.pdf',
  size: A4_LANDSCAPE,
  paint(page) {
    const night = '#101B33'
    const gold = '#CFAE5E'
    const w = page.getWidth()
    const cx = w / 2
    background(page, night)
    frame(page, 20, gold, 1.2)
    frame(page, 26, gold, 0.4)
    for (const m of corners(page, 34)) {
      draw(page, new Path(m).move(0, 26).line(0, 0).line(26, 0), { stroke: gold, width: 1.4 })
    }
    laurel(page, cx, 88, gold)
    draw(page, new Path().circle(cx, 88, 32), { fill: gold })
    draw(page, new Path().circle(cx, 88, 27), { stroke: night, width: 1 })
    draw(page, star(new Path(), cx, 89, 15), { fill: night })
    draw(page, new Path().move(cx - 160, 354).line(cx + 160, 354), { stroke: gold, width: 0.6 })
    for (const x of [cx - 164, cx + 164]) {
      draw(
        page,
        new Path().polygon([
          [x, 350],
          [x + 4, 354],
          [x, 358],
          [x - 4, 354],
        ]),
        { fill: gold },
      )
    }
    hairline(page, cx - 80, cx + 80, 492, '#8C7F5C')
    hairline(page, 590, 750, 492, '#8C7F5C')
  },
}

export const ARTWORK: readonly Artwork[] = [
  classic,
  modern,
  formal,
  workshop,
  internship,
  hindi,
  minimal,
  winner,
]
