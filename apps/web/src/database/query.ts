import { ref, shallowRef, watch, type Ref, type ShallowRef } from 'vue'
import { useSession } from './session.ts'

export interface Query<T> {
  data: ShallowRef<T>
  loading: Ref<boolean>
  error: ShallowRef<unknown>
}

/**
 * Runs `fetch` for the current key and again after every write (session revision).
 * A `null` key resets to `initial`. Late answers for an old key are dropped.
 */
export function useQuery<K extends string | number, T>(
  key: () => K | null,
  fetch: (key: K) => Promise<T>,
  initial: T,
): Query<T> {
  const session = useSession()
  const data = shallowRef<T>(initial)
  const loading = ref(false)
  const error = shallowRef<unknown>(null)
  let latest = 0

  watch(
    [key, session.revision],
    async ([current]) => {
      const run = ++latest
      if (current === null) {
        data.value = initial
        loading.value = false
        return
      }
      loading.value = true
      try {
        const value = await fetch(current)
        if (run !== latest) return
        data.value = value
        error.value = null
      } catch (failure) {
        if (run === latest) error.value = failure
      } finally {
        if (run === latest) loading.value = false
      }
    },
    { immediate: true },
  )

  return { data, loading, error }
}
