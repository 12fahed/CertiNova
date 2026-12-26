import {
  computed,
  inject,
  provide,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
  type ShallowRef,
} from 'vue'
import type { Failure, LayoutReport, LayoutResult, RowValues } from '@certinova/render'
import type { DocumentMutator } from '@/lib/design/commands.ts'
import type { LengthUnit } from '@/lib/design/units.ts'
import type { PhotoResolver } from '@/lib/recipients/photo-source.ts'
import { verifyQrGuard } from '@/lib/design/verify-qr.ts'
import type { RenderService } from '@/lib/render/render-service.ts'
import { createStudioActions, type StudioActions } from '@/lib/studio/actions.ts'
import { createDesignSession, type DesignSession } from '@/lib/studio/design-session.ts'
import type { DesignStore } from '@/lib/studio/design-store.ts'
import { familyLabel, type UploadedFont } from '@/lib/studio/fonts/catalog.ts'
import type { EditOptions } from '@/lib/studio/history.ts'
import { createSelection, type Selection } from '@/lib/studio/selection.ts'
import {
  bindStudioSettings,
  pushRecentColour,
  type SettingsPort,
} from '@/lib/studio/studio-settings.ts'
import {
  createViewportController,
  type ViewportController,
} from '@/lib/studio/viewport-controller.ts'
import type { Notice } from '@/lib/studio/warnings.ts'

/**
 * Everything the studio's panels share. Stage B (canvas interactions, layers, properties) and
 * stage C (row preview) inject this rather than passing props through the page.
 */
export interface StudioContext {
  readonly projectId: string
  readonly session: DesignSession
  readonly selection: Selection
  readonly viewport: ViewportController
  readonly render: RenderService
  readonly actions: StudioActions
  /** Unit for lengths in the panels. Designs always store pt. Saved in settings. */
  readonly unit: Ref<LengthUnit>
  /** Newest first, saved in settings. */
  readonly recentColours: Ref<string[]>
  /** False on phone widths: preview only. */
  readonly editable: ComputedRef<boolean>
  /** Verification QR codes may be shown (signed in on the web). */
  readonly verifiable: ComputedRef<boolean>
  /** The canvas's latest layout of the current document: overflow and font reports. */
  readonly layout: ShallowRef<LayoutResult | Failure | null>
  readonly report: ComputedRef<LayoutReport | null>
  /**
   * Notices by element ID from outside the current preview, shown under the element's own
   * warnings. Stage C fills it with the all-rows scan ("3 names shrink below 32 pt · Show rows").
   */
  readonly extraNotices: ShallowRef<ReadonlyMap<string, readonly Notice[]>>
  /** Field values the canvas shows. Null: each field's sample. Set by the row navigator. */
  readonly previewRow: ShallowRef<RowValues | null>
  /** The previewed list's photos for the canvas. Null: photos show as missing. */
  readonly previewPhotos: ShallowRef<PhotoResolver | null>
  /** Fonts uploaded to the workspace. */
  readonly uploadedFonts: ShallowRef<readonly UploadedFont[]>
  /** Why the last edit was refused, for a status line. */
  readonly editError: ShallowRef<string | null>
  /** A short message for the status line, e.g. after a paste. */
  readonly message: ShallowRef<string | null>
  /** Applies an edit when editing is allowed. False when it was refused. */
  edit(mutator: DocumentMutator, options: EditOptions): boolean
  rememberColour(colour: string): void
  refreshFonts(): Promise<void>
  fontName(family: string): string
  dispose(): void
}

const key: InjectionKey<StudioContext> = Symbol('studio')

export interface StudioOptions {
  readonly projectId: string
  readonly designId: string
  readonly store: DesignStore
  readonly render: RenderService
  readonly editable: Readonly<Ref<boolean>>
  /** Default: never (signed out). The session refuses edits that show a verification QR. */
  readonly verifiable?: Readonly<Ref<boolean>>
  /** Where the unit and recent colours are kept. */
  readonly settings?: SettingsPort
  readonly session?: DesignSession
}

export function createStudio(options: StudioOptions): StudioContext {
  const verifiable = computed(() => options.verifiable?.value ?? false)
  const session =
    options.session ??
    createDesignSession(options.designId, options.store, {
      guard: verifyQrGuard(() => verifiable.value),
    })
  const selection = createSelection()
  const viewport = createViewportController(() => session.document.value?.page ?? null)
  const editError = shallowRef<string | null>(null)
  const message = shallowRef<string | null>(null)
  const editable = computed(() => options.editable.value && session.state.value.status === 'ready')
  const unit = ref<LengthUnit>('mm')
  const recentColours = ref<string[]>([])
  const layout = shallowRef<LayoutResult | Failure | null>(null)
  const uploadedFonts = shallowRef<readonly UploadedFont[]>([])
  let unbind: (() => void) | null = null
  let disposed = false

  if (options.settings) {
    void bindStudioSettings(options.settings, unit, recentColours).then((stop) => {
      if (disposed) stop()
      else unbind = stop
    })
  }

  // Undo can remove a selected element; the selection follows the document.
  const stop = watch(session.document, (doc) => {
    if (doc) selection.keepOnly(doc.elements.map((element) => element.id))
  })

  function edit(mutator: DocumentMutator, options: EditOptions): boolean {
    if (!editable.value) return false
    const result = session.apply(mutator, options)
    editError.value = result.ok ? null : 'message' in result ? result.message : null
    return result.ok
  }

  const actions = createStudioActions({
    designId: options.designId,
    document: () => session.document.value,
    selection,
    edit,
    tell: (text) => (message.value = text),
  })

  return {
    projectId: options.projectId,
    session,
    selection,
    viewport,
    render: options.render,
    actions,
    unit,
    recentColours,
    editable,
    verifiable,
    layout,
    report: computed(() => {
      const value = layout.value
      return value && 'report' in value ? value.report : null
    }),
    extraNotices: shallowRef(new Map()),
    previewRow: shallowRef(null),
    previewPhotos: shallowRef(null),
    uploadedFonts,
    editError,
    message,
    edit,
    rememberColour(colour) {
      recentColours.value = pushRecentColour(recentColours.value, colour)
    },
    async refreshFonts() {
      const assets = await options.render.assets.list('font')
      uploadedFonts.value = assets.map((asset) => ({ sha256: asset.sha256, name: asset.name }))
    },
    fontName: (family) => familyLabel(family, uploadedFonts.value),
    dispose() {
      disposed = true
      stop()
      unbind?.()
      session.dispose()
    },
  }
}

export function provideStudio(studio: StudioContext): void {
  provide(key, studio)
}

export function useStudio(): StudioContext {
  const studio = inject(key, null)
  if (!studio) throw new Error('useStudio() is only available inside the design studio')
  return studio
}
