import type { ThumbnailTone } from '@/components/workspace/types.ts'

const tones: readonly ThumbnailTone[] = ['clay', 'oat', 'sage', 'lavender', 'paper', 'rose']

/** A stable placeholder colour per item until real thumbnails exist. */
export function toneFor(id: string): ThumbnailTone {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return tones[hash % tones.length] ?? 'paper'
}
