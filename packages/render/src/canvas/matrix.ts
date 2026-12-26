import type { Matrix } from '../scene/types.ts'

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

/** `outer ∘ inner`: applies `inner` first. */
export function multiply(outer: Matrix, inner: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = outer
  const [a2, b2, c2, d2, e2, f2] = inner
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ]
}

export function scaling(scale: number): Matrix {
  return [scale, 0, 0, scale, 0, 0]
}

export function applyX(m: Matrix, x: number, y: number): number {
  return m[0] * x + m[2] * y + m[4]
}

export function applyY(m: Matrix, x: number, y: number): number {
  return m[1] * x + m[3] * y + m[5]
}

const EPSILON = 1e-9

/** True when the matrix maps axis-aligned rectangles to axis-aligned rectangles. */
export function isAxisAligned(m: Matrix): boolean {
  const straight = Math.abs(m[1]) < EPSILON && Math.abs(m[2]) < EPSILON
  const quarter = Math.abs(m[0]) < EPSILON && Math.abs(m[3]) < EPSILON
  return straight || quarter
}

export function fromDomMatrix(m: DOMMatrix): Matrix {
  return [m.a, m.b, m.c, m.d, m.e, m.f]
}
