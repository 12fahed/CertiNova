import {
  inject,
  onScopeDispose,
  provide,
  shallowRef,
  watchEffect,
  type InjectionKey,
  type ShallowRef,
} from 'vue'

/** A focus screen's own heading, instead of "Step N of 4". */
export interface FocusHeading {
  readonly title: string
  /** Muted text after the title, e.g. "version 4 · saved". */
  readonly detail?: string
}

const key: InjectionKey<ShallowRef<FocusHeading | null>> = Symbol('focus-heading')

export function provideFocusHeading(): ShallowRef<FocusHeading | null> {
  const heading = shallowRef<FocusHeading | null>(null)
  provide(key, heading)
  return heading
}

/** Shows `heading()` in the focus header while the calling component is mounted. */
export function useFocusHeading(heading: () => FocusHeading | null): void {
  const target = inject(key, null)
  if (!target) return
  watchEffect(() => {
    target.value = heading()
  })
  onScopeDispose(() => {
    target.value = null
  })
}
