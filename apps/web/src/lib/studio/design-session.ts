import { computed, ref, shallowRef, type ComputedRef } from 'vue'
import { parseDesign, type DesignDocument, type Failure } from '@certinova/render'
import type { Design, DesignVersionSummary } from '@certinova/storage'
import type { DocumentMutator } from '@/lib/design/commands.ts'
import type { DocumentGuard } from '@/lib/design/verify-qr.ts'
import { createAutosave, type Autosave, type SaveStatus, type Timers } from './autosave.ts'
import type { DesignStore } from './design-store.ts'
import { createHistory, type EditOptions, type History } from './history.ts'

export type SessionState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready' }
  | { readonly status: 'missing' }
  /** The stored document does not pass `parseDesign`. Restoring a version can fix it. */
  | { readonly status: 'invalid'; readonly failure: Failure }
  | { readonly status: 'failed'; readonly error: unknown }

export type ApplyResult =
  | { readonly ok: true }
  | Failure
  | { readonly ok: false; code: 'not-ready' }
  | { readonly ok: false; code: 'refused'; message: string }

export interface DesignSession {
  readonly designId: string
  readonly state: ComputedRef<SessionState>
  /** The stored record (name, project). Its `document` is not kept up to date: use `document`. */
  readonly design: ComputedRef<Design | null>
  /** The current document, frozen. Null until loaded. */
  readonly document: ComputedRef<DesignDocument | null>
  /** Newest first. */
  readonly versions: ComputedRef<DesignVersionSummary[]>
  readonly latestVersion: ComputedRef<DesignVersionSummary | null>
  readonly canUndo: ComputedRef<boolean>
  readonly canRedo: ComputedRef<boolean>
  readonly undoLabel: ComputedRef<string | null>
  readonly redoLabel: ComputedRef<string | null>
  readonly saveStatus: ComputedRef<SaveStatus>
  readonly saveError: ComputedRef<unknown>
  load(): Promise<void>
  /**
   * Replaces the document with the stored one without the loading state, e.g. to show a
   * teammate's change. Drops undo history and anything unsaved.
   */
  reload(): Promise<void>
  /** Runs `mutator` on the current document. The result must pass `parseDesign`, else nothing changes. */
  apply(mutator: DocumentMutator, options: EditOptions): ApplyResult
  undo(): boolean
  redo(): boolean
  /** Ends the current coalesced edit (pointer up, blur). */
  seal(): void
  /** Writes pending changes now. Resolves true when storage has the current document. */
  flush(): Promise<boolean>
  saveVersion(label?: string | null): Promise<DesignVersionSummary>
  /** Restores a version as one undoable step. Storage keeps a snapshot of what it replaces. */
  restoreVersion(version: DesignVersionSummary): Promise<void>
  /** Replaces a broken document. A version of the broken one is saved first. */
  replaceInvalid(document: DesignDocument): Promise<void>
  dispose(): void
}

export interface DesignSessionOptions {
  readonly autosaveDelay?: number
  readonly timers?: Timers
  readonly now?: () => number
  readonly historyLimit?: number
  /** Rules beyond the format, such as what the platform allows. Undo and redo skip it. */
  readonly guard?: DocumentGuard
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const item of Object.values(value)) deepFreeze(item)
  }
  return value
}

export function validateDocument(raw: unknown): { ok: true; value: DesignDocument } | Failure {
  const parsed = parseDesign(raw)
  return parsed.ok ? { ok: true, value: deepFreeze(parsed.value) } : parsed
}

export function createDesignSession(
  designId: string,
  store: DesignStore,
  options: DesignSessionOptions = {},
): DesignSession {
  const state = shallowRef<SessionState>({ status: 'loading' })
  const design = shallowRef<Design | null>(null)
  const document = shallowRef<DesignDocument | null>(null)
  const versions = shallowRef<DesignVersionSummary[]>([])
  const canUndo = ref(false)
  const canRedo = ref(false)
  const undoLabel = ref<string | null>(null)
  const redoLabel = ref<string | null>(null)
  const saveStatus = ref<SaveStatus>('saved')
  const saveError = shallowRef<unknown>(null)

  let history: History<DesignDocument> | null = null
  let autosave: Autosave<DesignDocument> | null = null

  function syncHistory(): void {
    canUndo.value = history?.canUndo ?? false
    canRedo.value = history?.canRedo ?? false
    undoLabel.value = history?.undoLabel ?? null
    redoLabel.value = history?.redoLabel ?? null
  }

  function show(next: DesignDocument): void {
    document.value = next
    autosave?.change(next)
    syncHistory()
  }

  function start(record: Design, doc: DesignDocument): void {
    autosave?.dispose()
    design.value = record
    document.value = doc
    history = createHistory(doc, {
      ...(options.historyLimit !== undefined && { limit: options.historyLimit }),
      ...(options.now && { now: options.now }),
    })
    autosave = createAutosave(doc, {
      save: (value) => store.saveDocument(designId, value),
      ...(options.autosaveDelay !== undefined && { delay: options.autosaveDelay }),
      ...(options.timers && { timers: options.timers }),
      onChange(status, error) {
        saveStatus.value = status
        saveError.value = error
      },
    })
    saveStatus.value = 'saved'
    saveError.value = null
    syncHistory()
    state.value = { status: 'ready' }
  }

  async function refreshVersions(): Promise<void> {
    versions.value = await store.listVersions(designId)
  }

  async function load(): Promise<void> {
    state.value = { status: 'loading' }
    try {
      const record = await store.get(designId)
      if (!record) {
        state.value = { status: 'missing' }
        return
      }
      design.value = record
      await refreshVersions()
      const parsed = validateDocument(record.document)
      if (!parsed.ok) {
        state.value = { status: 'invalid', failure: parsed }
        return
      }
      start(record, parsed.value)
    } catch (error) {
      state.value = { status: 'failed', error }
    }
  }

  async function reload(): Promise<void> {
    const record = await store.get(designId)
    if (!record) {
      state.value = { status: 'missing' }
      return
    }
    await refreshVersions()
    const parsed = validateDocument(record.document)
    if (!parsed.ok) {
      state.value = { status: 'invalid', failure: parsed }
      return
    }
    start(record, parsed.value)
  }

  function apply(mutator: DocumentMutator, edit: EditOptions): ApplyResult {
    const current = document.value
    if (!history || !current || state.value.status !== 'ready') {
      return { ok: false, code: 'not-ready' }
    }
    const raw = mutator(current)
    if (raw === current) return { ok: true }
    const parsed = validateDocument(raw)
    if (!parsed.ok) return parsed
    const refused = options.guard?.(current, parsed.value)
    if (refused) return { ok: false, code: 'refused', message: refused }
    history.push(parsed.value, edit)
    show(parsed.value)
    return { ok: true }
  }

  function step(direction: 'undo' | 'redo'): boolean {
    const next = history?.[direction]()
    if (!next) return false
    show(next)
    return true
  }

  return {
    designId,
    state: computed(() => state.value),
    design: computed(() => design.value),
    document: computed(() => document.value),
    versions: computed(() => versions.value),
    latestVersion: computed(() => versions.value[0] ?? null),
    canUndo: computed(() => canUndo.value),
    canRedo: computed(() => canRedo.value),
    undoLabel: computed(() => undoLabel.value),
    redoLabel: computed(() => redoLabel.value),
    saveStatus: computed(() => saveStatus.value),
    saveError: computed(() => saveError.value),
    load,
    reload,
    apply,
    undo: () => step('undo'),
    redo: () => step('redo'),
    seal: () => history?.seal(),
    flush: () => autosave?.flush() ?? Promise.resolve(true),

    async saveVersion(label = null) {
      if (!(await autosave?.flush()) && autosave) throw autosave.error
      const version = await store.saveVersion(designId, label?.trim() || null)
      await refreshVersions()
      return version
    },

    async restoreVersion(version) {
      if (autosave && !(await autosave.flush())) throw autosave.error
      const raw = await store.restoreVersion(version.id)
      await refreshVersions()
      const parsed = validateDocument(raw)
      if (!parsed.ok) {
        state.value = { status: 'invalid', failure: parsed }
        return
      }
      if (!history || state.value.status !== 'ready') {
        if (design.value) start(design.value, parsed.value)
        return
      }
      history.push(parsed.value, { label: `restore version ${version.number}` })
      autosave?.markSaved(parsed.value)
      show(parsed.value)
    },

    async replaceInvalid(next) {
      const parsed = validateDocument(next)
      if (!parsed.ok) throw new Error(parsed.message)
      await store.saveVersion(designId, 'Before starting over')
      await store.saveDocument(designId, parsed.value)
      await refreshVersions()
      const record = design.value ?? (await store.get(designId))
      if (!record) {
        state.value = { status: 'missing' }
        return
      }
      start(record, parsed.value)
    },

    dispose() {
      autosave?.dispose()
    },
  }
}
