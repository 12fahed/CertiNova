import type { Run, RunStyle } from '@certinova/render'
import { normalizeRuns, type Chip } from '@/lib/design/runs.ts'

/**
 * The run editor's DOM: a contenteditable root holding one span per run. Text spans carry their
 * run style in `data-style`; chips are `contenteditable="false"` spans with the run in
 * `data-chip`. Typing goes through the browser (IME, Hindi input), then `readRuns` reads it back.
 */
export interface ChipView {
  readonly label: string
  readonly missing?: boolean
}

export interface RunDomOptions {
  chip(run: Chip): ChipView
  /** Inline CSS for a run style, so bold and colour show while editing. */
  css?(style: RunStyle | undefined): Record<string, string>
}

export const CHIP_CLASS =
  'mx-px inline-block rounded-md bg-brand-soft px-1.5 font-sans text-[12px] font-medium leading-5 text-brand-ink align-baseline select-none'
const MISSING_CHIP_CLASS = 'bg-bad-soft text-bad'

function applyCss(element: HTMLElement, css: Record<string, string>): void {
  for (const [key, value] of Object.entries(css)) element.style.setProperty(key, value)
}

export function renderRuns(root: HTMLElement, runs: readonly Run[], options: RunDomOptions): void {
  const doc = root.ownerDocument
  root.replaceChildren()
  for (const run of runs) {
    const span = doc.createElement('span')
    if (run.style) span.dataset['style'] = JSON.stringify(run.style)
    if (options.css) applyCss(span, options.css(run.style))
    if ('text' in run) {
      span.textContent = run.text
    } else {
      const { style: _style, ...chip } = run
      const view = options.chip(run)
      span.dataset['chip'] = JSON.stringify(chip)
      span.contentEditable = 'false'
      span.className = view.missing ? `${CHIP_CLASS} ${MISSING_CHIP_CLASS}` : CHIP_CLASS
      span.textContent = view.label
    }
    root.append(span)
  }
}

function parseStyle(element: HTMLElement, inherited: RunStyle | undefined): RunStyle | undefined {
  const raw = element.dataset['style']
  if (raw === undefined) return inherited
  try {
    return JSON.parse(raw) as RunStyle
  } catch {
    return inherited
  }
}

const BLOCKS = new Set(['DIV', 'P', 'LI'])

/** Runs as the DOM shows them now. */
export function readRuns(root: HTMLElement): Run[] {
  const runs: Run[] = []
  const last = lastLeaf(root)
  const walk = (node: Node, style: RunStyle | undefined): void => {
    if (node.nodeType === 3) {
      const text = (node as Text).data
      if (text) runs.push(style ? { text, style } : { text })
      return
    }
    if (node.nodeType !== 1) return
    const element = node as HTMLElement
    if (element.tagName === 'BR') {
      if (element !== last) runs.push(style ? { text: '\n', style } : { text: '\n' })
      return
    }
    const own = parseStyle(element, style)
    const chip = element.dataset['chip']
    if (chip !== undefined) {
      try {
        const run = JSON.parse(chip) as Chip
        runs.push(own ? { ...run, style: own } : run)
      } catch {
        // A damaged chip is dropped.
      }
      return
    }
    if (element !== root && BLOCKS.has(element.tagName) && runs.length > 0) {
      runs.push(style ? { text: '\n', style } : { text: '\n' })
    }
    for (const child of element.childNodes) walk(child, own)
  }
  walk(root, undefined)
  return normalizeRuns(runs)
}

function lastLeaf(root: Node): Node | null {
  let node = root.lastChild
  while (node && node.nodeType === 1 && !(node as HTMLElement).dataset['chip'] && node.lastChild) {
    node = node.lastChild
  }
  return node
}

function isChipNode(node: Node): node is HTMLElement {
  return node.nodeType === 1 && (node as HTMLElement).dataset['chip'] !== undefined
}

function nodeLength(node: Node): number {
  if (node.nodeType === 3) return (node as Text).data.length
  if (node.nodeType !== 1) return 0
  if (isChipNode(node) || (node as HTMLElement).tagName === 'BR') return 1
  let sum = 0
  for (const child of node.childNodes) sum += nodeLength(child)
  return sum
}

/** Model offset of a DOM position inside `root`. */
export function offsetOf(root: Node, container: Node, offset: number): number {
  let total = 0
  const walk = (node: Node): boolean => {
    if (node === container) {
      if (node.nodeType === 3) total += offset
      else for (let i = 0; i < offset; i++) total += nodeLength(node.childNodes[i]!)
      return true
    }
    if (node.nodeType === 3 || isChipNode(node)) {
      if (node.contains(container)) return true
      total += nodeLength(node)
      return false
    }
    for (const child of node.childNodes) if (walk(child)) return true
    return false
  }
  for (const child of root.childNodes) if (walk(child)) break
  if (container === root) {
    total = 0
    for (let i = 0; i < offset; i++) total += nodeLength(root.childNodes[i]!)
  }
  return total
}

export interface Offsets {
  readonly start: number
  readonly end: number
}

/** The selection inside `root` as model offsets, or null when it is elsewhere. */
export function selectionOffsets(root: HTMLElement): Offsets | null {
  const selection = root.ownerDocument.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null
  const a = offsetOf(root, range.startContainer, range.startOffset)
  const b = offsetOf(root, range.endContainer, range.endOffset)
  return { start: Math.min(a, b), end: Math.max(a, b) }
}

/** The DOM position of a model offset. Text before a boundary wins, so typing keeps its style. */
export function positionOf(root: Node, offset: number): { node: Node; offset: number } {
  let left = offset
  const children = [...root.childNodes]
  for (let i = 0; i < children.length; i++) {
    const child = children[i]!
    const length = nodeLength(child)
    if (child.nodeType === 3 && left <= length) return { node: child, offset: left }
    const element =
      child.nodeType === 1 && !isChipNode(child) && (child as HTMLElement).tagName !== 'BR'
    if (element && left <= length) return positionOf(child, left)
    if (!element && left === 0) return { node: root, offset: i }
    left -= length
  }
  return { node: root, offset: children.length }
}

export function setSelectionOffsets(root: HTMLElement, start: number, end = start): void {
  const selection = root.ownerDocument.getSelection()
  if (!selection) return
  const a = positionOf(root, start)
  const b = positionOf(root, end)
  const range = root.ownerDocument.createRange()
  range.setStart(a.node, a.offset)
  range.setEnd(b.node, b.offset)
  selection.removeAllRanges()
  selection.addRange(range)
}
