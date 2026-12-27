export type ButtonVariant = 'default' | 'outline' | 'ghost' | 'link'
export type ButtonSize = 'default' | 'sm' | 'icon'

// The web app's button styles (apps/web/src/components/ui/button), without the variant library.
const BASE =
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

const VARIANTS: Record<ButtonVariant, string> = {
  default: 'bg-primary text-primary-foreground hover:bg-primary-hover',
  outline: 'border border-input bg-surface text-foreground hover:bg-sand',
  ghost: 'text-ink-soft hover:bg-sand hover:text-foreground',
  link: 'text-brand-ink underline-offset-4 hover:underline',
}

const SIZES: Record<ButtonSize, string> = {
  default: 'h-10 px-4',
  sm: 'h-8 px-3 text-[13px]',
  icon: 'size-10',
}

export function buttonClass(variant: ButtonVariant = 'default', size: ButtonSize = 'default') {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`
}
