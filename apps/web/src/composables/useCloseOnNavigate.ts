import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'

/** An open flag for menus that should close after the route changes. */
export function useCloseOnNavigate() {
  const open = ref(false)
  const route = useRoute()
  watch(
    () => route.fullPath,
    () => {
      open.value = false
    },
  )
  return open
}
