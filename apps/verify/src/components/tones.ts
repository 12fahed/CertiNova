import type { Tone } from '@/lib/copy.ts'

/** Soft fill, border and icon colour per tone. Text stays foreground for AA contrast. */
export const TONE_CLASSES: Record<Tone, { card: string; icon: string }> = {
  good: { card: 'border-good/30 bg-good-soft', icon: 'text-good' },
  warn: { card: 'border-warn/30 bg-warn-soft', icon: 'text-warn' },
  bad: { card: 'border-bad/30 bg-bad-soft', icon: 'text-bad' },
  info: { card: 'border-info/30 bg-info-soft', icon: 'text-info' },
  neutral: { card: 'border-border bg-sand', icon: 'text-ink-soft' },
}
