import { onScopeDispose, ref, type Ref } from 'vue'

/** Tailwind's `md`: below it the app uses its phone layout. */
export const DESKTOP_QUERY = '(min-width: 768px)'

export function useMediaQuery(query: string): Readonly<Ref<boolean>> {
  const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query) : null
  const matches = ref(media?.matches ?? true)
  if (media) {
    const update = (): void => {
      matches.value = media.matches
    }
    media.addEventListener('change', update)
    onScopeDispose(() => media.removeEventListener('change', update))
  }
  return matches
}
