import type { ThumbnailTone } from '@/components/workspace/types.ts'

/** Placeholder thumbnail colours: a soft backdrop and a frame edge, light and dark. */
export const toneClasses: Record<
  ThumbnailTone,
  { backdrop: string; border: string; rule: string }
> = {
  clay: {
    backdrop: 'bg-[#f5e6de] dark:bg-[#3a2820]',
    border: 'border-[#c9b79c]',
    rule: 'bg-[#c9b79c]',
  },
  oat: {
    backdrop: 'bg-[#e3dacc] dark:bg-[#3e3d39]',
    border: 'border-[#b0aea5]',
    rule: 'bg-[#b0aea5]',
  },
  sage: {
    backdrop: 'bg-[#dde6e2] dark:bg-[#24302b]',
    border: 'border-[#9db5ab]',
    rule: 'bg-[#9db5ab]',
  },
  lavender: {
    backdrop: 'bg-[#e4e3ec] dark:bg-[#2a2933]',
    border: 'border-[#a9a8bd]',
    rule: 'bg-[#a9a8bd]',
  },
  paper: {
    backdrop: 'bg-[#f0eee6] dark:bg-[#30302e]',
    border: 'border-[#c2c0b6]',
    rule: 'bg-[#c2c0b6]',
  },
  rose: {
    backdrop: 'bg-[#f3e3e3] dark:bg-[#352626]',
    border: 'border-[#c9a9a9]',
    rule: 'bg-[#c9a9a9]',
  },
}
