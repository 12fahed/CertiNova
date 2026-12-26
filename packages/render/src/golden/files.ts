import { commands } from 'vitest/browser'
import { decodePng, encodePng, type Pixels } from '../canvas/testing/pixels.ts'

// Paths are relative to packages/render, where vitest's file commands resolve them.
export const BASELINE_DIR = 'src/golden/baselines'
/** Gitignored. Renders and diffs of failing fixtures, and the run's report. */
export const OUTPUT_DIR = '.golden-output'

export async function readBaseline(name: string): Promise<Pixels | undefined> {
  let base64: string
  try {
    base64 = await commands.readFile(`${BASELINE_DIR}/${name}.png`, 'base64')
  } catch {
    return undefined
  }
  return decodePng(fromBase64(base64))
}

export async function writeBaseline(name: string, pixels: Pixels): Promise<void> {
  await commands.writeFile(
    `${BASELINE_DIR}/${name}.png`,
    toBase64(await encodePng(pixels)),
    'base64',
  )
}

export async function writeOutput(name: string, pixels: Pixels): Promise<void> {
  await commands.writeFile(`${OUTPUT_DIR}/${name}.png`, toBase64(await encodePng(pixels)), 'base64')
}

export async function writeReport(lines: readonly string[]): Promise<void> {
  await commands.writeFile(`${OUTPUT_DIR}/report.txt`, `${lines.join('\n')}\n`)
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}
