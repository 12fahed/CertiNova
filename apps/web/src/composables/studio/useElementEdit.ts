import { computed, type ComputedRef } from 'vue'
import type { Element } from '@certinova/render'
import type { DocumentMutator } from '@/lib/design/commands.ts'
import { useStudio, type StudioContext } from './useStudio.ts'

export interface ElementEdit<T extends Element> {
  readonly studio: StudioContext
  /** False when the studio is read-only or the layer is locked. */
  readonly editable: ComputedRef<boolean>
  /**
   * Applies a change to the element. With `key`, repeated changes (typing, dragging a value)
   * merge into one undo step until `seal()`.
   */
  apply(mutator: DocumentMutator, label: string, key?: string): boolean
  seal(): void
  readonly element: () => T
}

/** Edits for the properties panel's sections, which each show one element. */
export function useElementEdit<T extends Element>(element: () => T): ElementEdit<T> {
  const studio = useStudio()
  const editable = computed(() => studio.editable.value && !element().locked)
  return {
    studio,
    editable,
    element,
    apply(mutator, label, key) {
      if (!editable.value) return false
      return studio.edit(mutator, {
        label,
        ...(key !== undefined && { coalesceKey: `${key}:${element().id}` }),
      })
    },
    seal: () => studio.session.seal(),
  }
}
