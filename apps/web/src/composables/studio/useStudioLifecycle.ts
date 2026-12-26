import { computed, onScopeDispose } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { useLeaveGuard } from '@/composables/useLeaveGuard.ts'
import {
  isInWidget,
  isTextEntry,
  rowStepKey,
  selectionKey,
  studioCommand,
  type StudioCommand,
} from '@/lib/studio/shortcuts.ts'
import type { RowPreview } from './useRowPreview.ts'
import type { StudioContext } from './useStudio.ts'

/**
 * Saves before the studio is left or hidden, and asks before leaving only when a save is still
 * waiting or has failed.
 */
export function useStudioAutosave(studio: StudioContext): void {
  const { session } = studio
  const flush = (): void => {
    void session.flush()
  }

  onBeforeRouteLeave(async () => {
    await session.flush()
  })
  onBeforeRouteUpdate(async (to, from) => {
    if (to.params['designId'] !== from.params['designId']) await session.flush()
  })

  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') flush()
  }
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', flush)
  onScopeDispose(() => {
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', flush)
    flush()
  })

  const unsaved = computed(() => session.saveStatus.value !== 'saved')
  useLeaveGuard({
    dirty: unsaved,
    detail: computed(() =>
      session.saveStatus.value === 'error'
        ? 'The last change could not be saved on this device.'
        : undefined,
    ),
  })
}

/** Where arrow keys move the selection: the canvas, or nothing focused. */
function arrowTarget(target: EventTarget | null): boolean {
  if (!target || target === document.body || target === document.documentElement) return true
  return (
    typeof (target as Element).closest === 'function' &&
    (target as Element).closest('[data-canvas-keys]') !== null
  )
}

/**
 * Keyboard shortcuts of the studio. Text fields keep their own undo, selection and clipboard;
 * menus and dialogs keep their own keys.
 */
export function useStudioShortcuts(studio: StudioContext): void {
  const { actions, session, viewport } = studio

  function run(command: StudioCommand): boolean {
    if (typeof command === 'object') {
      actions.reorder(command.reorder)
      return true
    }
    switch (command) {
      case 'undo':
        if (studio.editable.value) session.undo()
        return true
      case 'redo':
        if (studio.editable.value) session.redo()
        return true
      case 'zoom-in':
        viewport.zoomIn()
        return true
      case 'zoom-out':
        viewport.zoomOut()
        return true
      case 'zoom-fit':
        viewport.fit()
        return true
      case 'select-all':
        actions.selectAll()
        return true
      case 'duplicate':
        actions.duplicate()
        return true
      case 'copy':
        return actions.copy()
      case 'cut':
        return actions.cut()
      case 'paste':
        actions.paste()
        return true
      case 'group':
        actions.group()
        return true
      case 'ungroup':
        actions.ungroup()
        return true
    }
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return
    const inText = isTextEntry(event.target)
    const command = studioCommand(event)
    if (command) {
      const zoom = command === 'zoom-in' || command === 'zoom-out' || command === 'zoom-fit'
      if (inText && !zoom) return
      if (isInWidget(event.target) && !zoom) return
      if (typeof window.getSelection === 'function' && command === 'copy') {
        const text = window.getSelection()?.toString()
        if (text) return
      }
      if (run(command)) event.preventDefault()
      return
    }
    if (inText || isInWidget(event.target)) return
    const key = selectionKey(event)
    if (!key) return
    if (key === 'escape') {
      if (studio.selection.ids.value.length === 0) return
      actions.clearSelection()
      event.preventDefault()
      return
    }
    if (key === 'delete') {
      if (studio.selection.ids.value.length === 0) return
      actions.remove()
      event.preventDefault()
      return
    }
    if (!arrowTarget(event.target) || studio.selection.ids.value.length === 0) return
    actions.nudge(key.nudge.dx, key.nudge.dy)
    event.preventDefault()
  }
  const onKeyUp = (event: KeyboardEvent): void => {
    const key = selectionKey(event)
    if (key && typeof key === 'object') session.seal()
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  onScopeDispose(() => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
  })
}

/**
 * Alt+← and Alt+→ step through recipient rows. Only while a list is shown, so the browser's
 * Back shortcut still works in sample mode. Text fields keep Alt+arrows for moving by word.
 */
export function useRowShortcuts(preview: RowPreview): void {
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || isTextEntry(event.target)) return
    const delta = rowStepKey(event)
    if (delta === null || preview.position.value.kind !== 'row') return
    event.preventDefault()
    preview.step(delta)
  }
  window.addEventListener('keydown', onKeyDown)
  onScopeDispose(() => window.removeEventListener('keydown', onKeyDown))
}
