import { createFontSource } from './source.ts'
import type { BundledFontFile, FontSource } from './types.ts'

// Literal URLs so bundlers such as Vite emit each file as an asset. Keep in step with manifest.ts.
const URLS: Readonly<Record<string, () => URL>> = {
  'allura/allura-regular.ttf': () => new URL('../files/allura/allura-regular.ttf', import.meta.url),
  'cinzel/cinzel.ttf': () => new URL('../files/cinzel/cinzel.ttf', import.meta.url),
  'cormorant-garamond/cormorant-garamond-italic.ttf': () =>
    new URL('../files/cormorant-garamond/cormorant-garamond-italic.ttf', import.meta.url),
  'cormorant-garamond/cormorant-garamond.ttf': () =>
    new URL('../files/cormorant-garamond/cormorant-garamond.ttf', import.meta.url),
  'dancing-script/dancing-script.ttf': () =>
    new URL('../files/dancing-script/dancing-script.ttf', import.meta.url),
  'eb-garamond/eb-garamond.ttf': () =>
    new URL('../files/eb-garamond/eb-garamond.ttf', import.meta.url),
  'great-vibes/great-vibes-regular.ttf': () =>
    new URL('../files/great-vibes/great-vibes-regular.ttf', import.meta.url),
  'hind/hind-regular.ttf': () => new URL('../files/hind/hind-regular.ttf', import.meta.url),
  'hind/hind-semibold.ttf': () => new URL('../files/hind/hind-semibold.ttf', import.meta.url),
  'inter/inter.ttf': () => new URL('../files/inter/inter.ttf', import.meta.url),
  'lato/lato-bold.ttf': () => new URL('../files/lato/lato-bold.ttf', import.meta.url),
  'lato/lato-regular.ttf': () => new URL('../files/lato/lato-regular.ttf', import.meta.url),
  'libre-baskerville/libre-baskerville-italic.ttf': () =>
    new URL('../files/libre-baskerville/libre-baskerville-italic.ttf', import.meta.url),
  'libre-baskerville/libre-baskerville.ttf': () =>
    new URL('../files/libre-baskerville/libre-baskerville.ttf', import.meta.url),
  'lora/lora-italic.ttf': () => new URL('../files/lora/lora-italic.ttf', import.meta.url),
  'lora/lora.ttf': () => new URL('../files/lora/lora.ttf', import.meta.url),
  'montserrat/montserrat.ttf': () => new URL('../files/montserrat/montserrat.ttf', import.meta.url),
  'mukta/mukta-bold.ttf': () => new URL('../files/mukta/mukta-bold.ttf', import.meta.url),
  'mukta/mukta-regular.ttf': () => new URL('../files/mukta/mukta-regular.ttf', import.meta.url),
  'noto-sans-devanagari/noto-sans-devanagari.ttf': () =>
    new URL('../files/noto-sans-devanagari/noto-sans-devanagari.ttf', import.meta.url),
  'noto-sans/noto-sans.ttf': () => new URL('../files/noto-sans/noto-sans.ttf', import.meta.url),
  'noto-serif-devanagari/noto-serif-devanagari.ttf': () =>
    new URL('../files/noto-serif-devanagari/noto-serif-devanagari.ttf', import.meta.url),
  'open-sans/open-sans-italic.ttf': () =>
    new URL('../files/open-sans/open-sans-italic.ttf', import.meta.url),
  'open-sans/open-sans.ttf': () => new URL('../files/open-sans/open-sans.ttf', import.meta.url),
  'parisienne/parisienne-regular.ttf': () =>
    new URL('../files/parisienne/parisienne-regular.ttf', import.meta.url),
  'pinyon-script/pinyon-script-regular.ttf': () =>
    new URL('../files/pinyon-script/pinyon-script-regular.ttf', import.meta.url),
  'playfair-display/playfair-display-italic.ttf': () =>
    new URL('../files/playfair-display/playfair-display-italic.ttf', import.meta.url),
  'playfair-display/playfair-display.ttf': () =>
    new URL('../files/playfair-display/playfair-display.ttf', import.meta.url),
  'poppins/poppins-bold.ttf': () => new URL('../files/poppins/poppins-bold.ttf', import.meta.url),
  'poppins/poppins-regular.ttf': () =>
    new URL('../files/poppins/poppins-regular.ttf', import.meta.url),
  'poppins/poppins-semibold.ttf': () =>
    new URL('../files/poppins/poppins-semibold.ttf', import.meta.url),
  'raleway/raleway-italic.ttf': () =>
    new URL('../files/raleway/raleway-italic.ttf', import.meta.url),
  'raleway/raleway.ttf': () => new URL('../files/raleway/raleway.ttf', import.meta.url),
  'rozha-one/rozha-one-regular.ttf': () =>
    new URL('../files/rozha-one/rozha-one-regular.ttf', import.meta.url),
  'source-serif-4/source-serif-4.ttf': () =>
    new URL('../files/source-serif-4/source-serif-4.ttf', import.meta.url),
  'tiro-devanagari-hindi/tiro-devanagari-hindi-regular.ttf': () =>
    new URL('../files/tiro-devanagari-hindi/tiro-devanagari-hindi-regular.ttf', import.meta.url),
}

/** URL of a bundled file: a `file:` URL in Node, an asset URL in a bundled web app. */
export function fontFileUrl(file: BundledFontFile): URL {
  const url = URLS[file.path]
  if (!url) throw new Error(`no URL for bundled font ${file.path}`)
  return url()
}

export function bundledFontPaths(): string[] {
  return Object.keys(URLS)
}

/** Reader for browsers and workers: fetches the file from its asset URL. */
export async function fetchFontFile(file: BundledFontFile): Promise<Uint8Array> {
  const response = await fetch(fontFileUrl(file))
  if (!response.ok) throw new Error(`font ${file.path}: HTTP ${response.status}`)
  return new Uint8Array(await response.arrayBuffer())
}

/** FontSource for browsers and workers: fetches each file from its asset URL on first use. */
export function createWebFontSource(): FontSource {
  return createFontSource(fetchFontFile)
}
