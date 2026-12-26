import type { Starter } from '@/starters/index.ts'
import type { StarterAsset, StarterOption, StarterSource } from './starter-source.ts'

/** A starter from `src/starters` as a gallery option: one PDF template, fetched once. */
export function starterOption(
  starter: Starter,
  fetchBytes: (url: URL) => Promise<Uint8Array> = fetchUrl,
): StarterOption {
  let assets: Promise<readonly StarterAsset[]> | null = null
  return {
    id: starter.id,
    name: starter.name,
    description: starter.description,
    detail: `${starter.paper.size} ${starter.paper.orientation}`,
    assets() {
      assets ??= fetchBytes(starter.template).then((bytes) => [
        { kind: 'template', name: `${starter.name}.pdf`, mime: 'application/pdf', bytes },
      ])
      assets.catch(() => (assets = null))
      return assets
    },
    createDocument: ([template]) => {
      if (!template) throw new Error('The starter template is missing')
      return starter.createDocument(template)
    },
  }
}

async function fetchUrl(url: URL): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not load ${url.pathname}`)
  return new Uint8Array(await response.arrayBuffer())
}

/** The starters that ship with the app, imported on first use. */
export const bundledStarterSource: StarterSource = {
  async list() {
    const { STARTERS } = await import('@/starters/index.ts')
    return STARTERS.map((starter) => starterOption(starter))
  },
}
