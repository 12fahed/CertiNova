import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createCanvas, GlobalFonts, Path2D, type SKRSContext2D } from '@napi-rs/canvas'
import { fingerprintOf, type OgCard } from './cache.ts'

export const OG_WIDTH = 1200
export const OG_HEIGHT = 630

const require = createRequire(import.meta.url)

/** Self-hosted fonts, the same files the site serves. */
const FONT_FILES = {
  'CN Serif': '@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2',
  'CN Sans': '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2',
  'CN Mono': '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2',
} as const

const COLORS = {
  background: '#faf9f5',
  frame: '#e3dacc',
  foreground: '#141413',
  muted: '#5e5d59',
  brand: '#d97757',
  brandDeep: '#ae5630',
  brandInk: '#9a4a2a',
  brandSoft: '#f5e6de',
  white: '#ffffff',
}

let fontsReady = false

function registerFonts(): void {
  if (fontsReady) return
  for (const [family, file] of Object.entries(FONT_FILES)) {
    GlobalFonts.registerFromPath(require.resolve(file), family)
  }
  fontsReady = true
}

/** Changes when this renderer or its fonts change, which invalidates every cached card. */
export function rendererFingerprint(): string {
  const parts: (string | Uint8Array)[] = [readFileSync(new URL(import.meta.url))]
  for (const file of Object.values(FONT_FILES)) parts.push(readFileSync(require.resolve(file)))
  return fingerprintOf(parts)
}

/** Breaks text into lines that fit `width`, ending with an ellipsis if it runs past `maxLines`. */
function wrap(ctx: SKRSContext2D, text: string, width: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width <= width || !line) {
      line = next
    } else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  let last = kept[maxLines - 1] ?? ''
  while (last && ctx.measureText(`${last}…`).width > width) last = last.replace(/\s*\S+$/, '')
  kept[maxLines - 1] = `${last}…`
  return kept
}

function drawMark(ctx: SKRSContext2D, x: number, y: number, size: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 28, size / 28)
  ctx.fillStyle = COLORS.brand
  ctx.beginPath()
  ctx.arc(14, 12, 10, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = COLORS.white
  ctx.lineWidth = 2.2
  ctx.stroke(new Path2D('M9.5 12.2l3 3 6-6'))
  ctx.lineCap = 'butt'
  ctx.strokeStyle = COLORS.brandDeep
  ctx.lineWidth = 1.6
  ctx.stroke(new Path2D('M9 20l-1.5 6 4-2 2.5 2V21.5M19 20l1.5 6-4-2'))
  ctx.restore()
}

function roundRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

/** Draws one 1200×630 Open Graph card and returns it as PNG bytes. */
export function renderOgCard(card: OgCard): Uint8Array {
  registerFonts()
  const canvas = createCanvas(OG_WIDTH, OG_HEIGHT)
  const ctx = canvas.getContext('2d')
  const left = 96
  const textWidth = OG_WIDTH - left * 2

  ctx.fillStyle = COLORS.background
  ctx.fillRect(0, 0, OG_WIDTH, OG_HEIGHT)
  // A double rule, like the border of a printed certificate.
  ctx.strokeStyle = COLORS.frame
  ctx.lineWidth = 2
  ctx.strokeRect(28, 28, OG_WIDTH - 56, OG_HEIGHT - 56)
  ctx.lineWidth = 1
  ctx.strokeRect(40, 40, OG_WIDTH - 80, OG_HEIGHT - 80)

  drawMark(ctx, left - 4, 84, 60)
  ctx.fillStyle = COLORS.foreground
  ctx.font = '600 40px "CN Serif"'
  ctx.textBaseline = 'middle'
  ctx.fillText('CertiNova', left + 66, 112)

  let y = 196
  if (card.eyebrow) {
    ctx.font = '600 22px "CN Sans"'
    const pill = ctx.measureText(card.eyebrow).width + 32
    ctx.fillStyle = COLORS.brandSoft
    roundRect(ctx, left, y, pill, 40, 20)
    ctx.fillStyle = COLORS.brandInk
    ctx.fillText(card.eyebrow, left + 16, y + 21)
    y += 64
  }

  ctx.textBaseline = 'alphabetic'
  let size = 68
  let lines: string[] = []
  for (; size >= 48; size -= 10) {
    ctx.font = `400 ${size}px "CN Serif"`
    lines = wrap(ctx, card.title, textWidth, size > 48 ? 2 : 3)
    if (!lines.some((l) => l.endsWith('…'))) break
  }
  ctx.fillStyle = COLORS.foreground
  const titleLead = Math.round(size * 1.12)
  for (const line of lines) {
    y += titleLead
    ctx.fillText(line, left, y)
  }

  ctx.font = '400 30px "CN Sans"'
  ctx.fillStyle = COLORS.muted
  const room = Math.max(1, Math.floor((520 - y) / 42))
  y += 30
  for (const line of wrap(ctx, card.description, textWidth, Math.min(3, room))) {
    y += 42
    ctx.fillText(line, left, y)
  }

  ctx.font = '500 22px "CN Mono"'
  ctx.fillStyle = COLORS.muted
  ctx.fillText(card.host, left, 560)
  ctx.font = '600 22px "CN Sans"'
  ctx.fillStyle = COLORS.brandInk
  ctx.textAlign = 'right'
  ctx.fillText('Free and open source', OG_WIDTH - left, 560)

  return canvas.toBuffer('image/png')
}
