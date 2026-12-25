import { cva, type VariantProps } from 'class-variance-authority'

export { default as Button } from './Button.vue'

export const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary-hover',
        // Clay deep is reserved for Issue, the one counted action.
        issue: 'bg-action font-semibold text-on-action hover:bg-action-hover',
        destructive: 'bg-destructive font-semibold text-destructive-foreground hover:opacity-90',
        outline: 'border border-input bg-surface text-foreground hover:bg-sand',
        secondary: 'bg-sand text-foreground hover:bg-oat',
        ghost: 'text-ink-soft hover:bg-sand hover:text-foreground',
        link: 'text-brand-ink underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4',
        sm: 'h-8 px-3 text-[13px]',
        lg: 'h-11 px-6',
        icon: 'size-10',
        'icon-sm': 'size-8',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export type ButtonVariants = VariantProps<typeof buttonVariants>
