import { cva, type VariantProps } from 'class-variance-authority'

export { default as Badge } from './Badge.vue'

/** Status colours are soft fills with dark text, all above 4.5:1. */
export const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      tone: {
        neutral: 'bg-sand text-ink-soft',
        brand: 'bg-brand-soft text-brand-ink',
        good: 'bg-good-soft text-good',
        warn: 'bg-warn-soft text-warn',
        bad: 'bg-bad-soft text-bad',
        info: 'bg-info-soft text-info',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  },
)

export type BadgeVariants = VariantProps<typeof badgeVariants>
export type BadgeTone = NonNullable<BadgeVariants['tone']>
