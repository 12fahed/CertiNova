import { LineCapStyle, rgb, type PDFPage } from 'pdf-lib'

// All coordinates are PDF points with the origin at the top-left and y down, like the design.

export type Matrix = readonly [number, number, number, number, number, number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** `then(a, b)` applies `a` first, then `b`. */
export function then(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5],
  ]
}

export function chain(...matrices: Matrix[]): Matrix {
  return matrices.reduce(then, IDENTITY)
}

export const translate = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y]
export const scale = (sx: number, sy = sx): Matrix => [sx, 0, 0, sy, 0, 0]
export function rotate(degrees: number): Matrix {
  const r = (degrees * Math.PI) / 180
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]
}

const KAPPA = 0.5522847498

function num(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return String(Object.is(rounded, -0) ? 0 : rounded)
}

export class Path {
  private readonly parts: string[] = []
  private readonly matrix: Matrix

  constructor(matrix: Matrix = IDENTITY) {
    this.matrix = matrix
  }

  private point(x: number, y: number): string {
    const m = this.matrix
    return `${num(m[0] * x + m[2] * y + m[4])} ${num(m[1] * x + m[3] * y + m[5])}`
  }

  move(x: number, y: number): this {
    this.parts.push(`M${this.point(x, y)}`)
    return this
  }

  line(x: number, y: number): this {
    this.parts.push(`L${this.point(x, y)}`)
    return this
  }

  curve(x1: number, y1: number, x2: number, y2: number, x: number, y: number): this {
    this.parts.push(`C${this.point(x1, y1)} ${this.point(x2, y2)} ${this.point(x, y)}`)
    return this
  }

  close(): this {
    this.parts.push('Z')
    return this
  }

  rect(x: number, y: number, width: number, height: number): this {
    return this.move(x, y)
      .line(x + width, y)
      .line(x + width, y + height)
      .line(x, y + height)
      .close()
  }

  roundRect(x: number, y: number, width: number, height: number, r: number): this {
    const k = r * (1 - KAPPA)
    const right = x + width
    const bottom = y + height
    return this.move(x + r, y)
      .line(right - r, y)
      .curve(right - k, y, right, y + k, right, y + r)
      .line(right, bottom - r)
      .curve(right, bottom - k, right - k, bottom, right - r, bottom)
      .line(x + r, bottom)
      .curve(x + k, bottom, x, bottom - k, x, bottom - r)
      .line(x, y + r)
      .curve(x, y + k, x + k, y, x + r, y)
      .close()
  }

  circle(cx: number, cy: number, r: number): this {
    const k = r * KAPPA
    return this.move(cx + r, cy)
      .curve(cx + r, cy + k, cx + k, cy + r, cx, cy + r)
      .curve(cx - k, cy + r, cx - r, cy + k, cx - r, cy)
      .curve(cx - r, cy - k, cx - k, cy - r, cx, cy - r)
      .curve(cx + k, cy - r, cx + r, cy - k, cx + r, cy)
      .close()
  }

  /** An arc of up to 90° per segment, from `start` to `end` degrees (clockwise on the page). */
  arc(cx: number, cy: number, r: number, start: number, end: number, moveFirst = true): this {
    const steps = Math.max(1, Math.ceil(Math.abs(end - start) / 90))
    const step = ((end - start) / steps) * (Math.PI / 180)
    let a = (start * Math.PI) / 180
    if (moveFirst) this.move(cx + r * Math.cos(a), cy + r * Math.sin(a))
    const k = (4 / 3) * Math.tan(step / 4) * r
    for (let i = 0; i < steps; i++) {
      const b = a + step
      this.curve(
        cx + r * Math.cos(a) - k * Math.sin(a),
        cy + r * Math.sin(a) + k * Math.cos(a),
        cx + r * Math.cos(b) + k * Math.sin(b),
        cy + r * Math.sin(b) - k * Math.cos(b),
        cx + r * Math.cos(b),
        cy + r * Math.sin(b),
      )
      a = b
    }
    return this
  }

  polygon(points: readonly (readonly [number, number])[]): this {
    points.forEach(([x, y], index) => (index === 0 ? this.move(x, y) : this.line(x, y)))
    return this.close()
  }

  toString(): string {
    return this.parts.join('')
  }
}

export interface Paint {
  fill?: string
  stroke?: string
  width?: number
  opacity?: number
  round?: boolean
}

function color(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16)
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255)
}

export function draw(page: PDFPage, path: Path, paint: Paint): void {
  page.drawSvgPath(path.toString(), {
    x: 0,
    y: page.getHeight(),
    ...(paint.fill !== undefined && { color: color(paint.fill) }),
    ...(paint.stroke !== undefined && {
      borderColor: color(paint.stroke),
      borderWidth: paint.width ?? 1,
    }),
    ...(paint.opacity !== undefined && { opacity: paint.opacity, borderOpacity: paint.opacity }),
    ...(paint.round === true && { borderLineCap: LineCapStyle.Round }),
  })
}

/** A five-pointed star centred on (cx, cy), point up. */
export function star(
  path: Path,
  cx: number,
  cy: number,
  outer: number,
  inner = outer * 0.42,
): Path {
  const points: [number, number][] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner
    const a = ((-90 + i * 36) * Math.PI) / 180
    points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)])
  }
  return path.polygon(points)
}

/** An almond-shaped leaf from (0, 0) to (length, 0) in the path's own space. */
export function leaf(path: Path, length: number, width: number): Path {
  const w = width / 2
  return path
    .move(0, 0)
    .curve(length * 0.3, -w * 1.3, length * 0.75, -w, length, 0)
    .curve(length * 0.75, w, length * 0.3, w * 1.3, 0, 0)
    .close()
}

/** A horizontal rule with a small diamond in the middle and a dot at each end. */
export function ornamentRule(
  page: PDFPage,
  cx: number,
  y: number,
  half: number,
  colour: string,
): void {
  draw(
    page,
    new Path()
      .move(cx - half, y)
      .line(cx - 12, y)
      .move(cx + 12, y)
      .line(cx + half, y),
    { stroke: colour, width: 0.7 },
  )
  draw(
    page,
    new Path()
      .polygon([
        [cx, y - 4.5],
        [cx + 4.5, y],
        [cx, y + 4.5],
        [cx - 4.5, y],
      ])
      .circle(cx - half - 3, y, 1.4)
      .circle(cx + half + 3, y, 1.4),
    { fill: colour },
  )
}
