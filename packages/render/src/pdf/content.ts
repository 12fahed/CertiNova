import type { Matrix, Rect } from '../scene/types.ts'

// Bezier handle length for a quarter circle.
const KAPPA = 0.5522847498

/** A number as PDF content syntax: fixed point, no exponent, no trailing zeros. */
export function num(value: number, digits = 3): string {
  const scale = 10 ** digits
  const rounded = Math.round(value * scale) / scale
  if (rounded === 0) return '0'
  return rounded.toFixed(digits).replace(/\.?0+$/, '')
}

/** `#RRGGBB` as three 0–1 components. */
export function rgb(color: string): string {
  const channel = (offset: number) =>
    num(Number.parseInt(color.slice(offset, offset + 2), 16) / 255)
  return `${channel(1)} ${channel(3)} ${channel(5)}`
}

export function hex4(value: number): string {
  return value.toString(16).toUpperCase().padStart(4, '0')
}

/** UTF-16BE hex digits of `text`, without a byte order mark. */
export function utf16Hex(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) out += hex4(text.charCodeAt(i))
  return out
}

/** Builds a page content stream as text. Coordinates are written as given. */
export class ContentBuilder {
  private readonly lines: string[] = []

  raw(line: string): this {
    this.lines.push(line)
    return this
  }

  save(): this {
    return this.raw('q')
  }

  restore(): this {
    return this.raw('Q')
  }

  transform(m: Matrix): this {
    const [a, b, c, d, e, f] = m
    if (a === 1 && b === 0 && c === 0 && d === 1 && e === 0 && f === 0) return this
    return this.raw(`${num(a, 6)} ${num(b, 6)} ${num(c, 6)} ${num(d, 6)} ${num(e)} ${num(f)} cm`)
  }

  graphicsState(name: string): this {
    return this.raw(`${name} gs`)
  }

  fillColor(color: string): this {
    return this.raw(`${rgb(color)} rg`)
  }

  rect(rect: Rect): this {
    return this.raw(`${num(rect.x)} ${num(rect.y)} ${num(rect.width)} ${num(rect.height)} re`)
  }

  roundedRect(rect: Rect, radius: number): this {
    if (radius <= 0) return this.rect(rect)
    const { x, y, width, height } = rect
    const r = Math.min(radius, width / 2, height / 2)
    const k = r * KAPPA
    const right = x + width
    const bottom = y + height
    return this.raw(`${num(x + r)} ${num(y)} m`)
      .raw(`${num(right - r)} ${num(y)} l`)
      .curve(right - r + k, y, right, y + r - k, right, y + r)
      .raw(`${num(right)} ${num(bottom - r)} l`)
      .curve(right, bottom - r + k, right - r + k, bottom, right - r, bottom)
      .raw(`${num(x + r)} ${num(bottom)} l`)
      .curve(x + r - k, bottom, x, bottom - r + k, x, bottom - r)
      .raw(`${num(x)} ${num(y + r)} l`)
      .curve(x, y + r - k, x + r - k, y, x + r, y)
      .raw('h')
  }

  fill(): this {
    return this.raw('f')
  }

  clip(): this {
    return this.raw('W n')
  }

  drawXObject(name: string): this {
    return this.raw(`${name} Do`)
  }

  toString(): string {
    return this.lines.join('\n')
  }

  private curve(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): this {
    return this.raw(`${num(x1)} ${num(y1)} ${num(x2)} ${num(y2)} ${num(x3)} ${num(y3)} c`)
  }
}
