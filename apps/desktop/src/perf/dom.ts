/** Small page helpers for the in-app measurement: find what a person sees, wait for it. */

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))

/** Polls every frame until `find` returns something, or fails after `timeoutMs`. */
export async function waitFor<T>(
  what: string,
  find: () => T | null | undefined | false,
  timeoutMs = 60_000,
): Promise<T> {
  const until = performance.now() + timeoutMs
  for (;;) {
    const found = find()
    if (found) return found
    if (performance.now() > until) throw new Error(`Timed out waiting for ${what}`)
    await nextFrame()
  }
}

const text = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim() ?? ''

export function button(name: string, root: ParentNode = document): HTMLButtonElement | null {
  return (
    [...root.querySelectorAll('button')].find(
      (b) => text(b) === name || b.getAttribute('aria-label') === name,
    ) ?? null
  )
}

/** A section labelled by a heading with this text. */
export function region(name: string): HTMLElement | null {
  for (const section of document.querySelectorAll<HTMLElement>('[aria-labelledby]')) {
    const label = document.getElementById(section.getAttribute('aria-labelledby')!)
    if (label && text(label) === name) return section
  }
  return null
}

export function byTestId(id: string): HTMLElement | null {
  return document.querySelector(`[data-testid="${id}"]`)
}

export function hasText(value: string, root: ParentNode = document.body): boolean {
  return (root as Element).textContent?.includes(value) ?? false
}

/** Presses a button of a segmented choice, e.g. "Download as" → "PDF files", once it shows. */
export async function choose(group: string, option: string): Promise<void> {
  const target = await waitFor(
    `"${option}" in "${group}"`,
    () => {
      const root = document.querySelector(`[role="group"][aria-label="${group}"]`)
      return root && button(option, root)
    },
    5_000,
  )
  target.click()
  await waitFor(`"${option}" pressed`, () => target.getAttribute('aria-pressed') === 'true', 5_000)
}

export function setFile(input: HTMLInputElement, file: File): void {
  const transfer = new DataTransfer()
  transfer.items.add(file)
  input.files = transfer.files
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

export interface Frames {
  readonly frameMaxMs: number
  readonly frameP95Ms: number
  /** Frames over 50 ms: the page could not paint for that long. */
  readonly framesOver50: number
}

/** Records the gaps between frames until stopped: how long the page could not paint. */
export function frameProbe(): () => Frames {
  const frames: number[] = []
  let last = performance.now()
  let running = true
  const tick = (now: number) => {
    frames.push(now - last)
    last = now
    if (running) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  return () => {
    running = false
    const sorted = [...frames].sort((a, b) => a - b)
    return {
      frameMaxMs: Math.round(sorted.at(-1) ?? 0),
      frameP95Ms: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
      framesOver50: frames.filter((ms) => ms > 50).length,
    }
  }
}

export { nextFrame }
