import { computed, ref, shallowRef, watch, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import type { DesignDocument } from '@certinova/render'
import {
  checkVerifyUrlSizes,
  exampleFileName,
  inMemoryExportNotice,
  unknownTokens,
  type GenerateRow,
  type PngScale,
  type UrlSizeIssue,
} from '@/lib/generate/index.ts'
import {
  DEFAULT_ISSUE_OPTIONS,
  fileExtension,
  outputFormat,
  parseDay,
  today,
  type FormatType,
} from '@/lib/issue/options.ts'
import { usesUploadedFonts } from '@/lib/signing/publish.ts'
import type { IssueRequest } from './issue-actions.ts'
import type { IssueSources } from './issue-sources.ts'
import type { IssueEnv } from './useIssueEnv.ts'
import type { IssuerKey } from './useIssuerKey.ts'

export interface IssueForm {
  readonly format: Ref<FormatType>
  readonly pngScale: Ref<PngScale>
  /** One file per certificate into a folder (desktop), rather than a ZIP. */
  readonly folder: Ref<boolean>
  readonly fileNamePattern: Ref<string>
  readonly endsOn: Ref<boolean>
  /** `yyyy-mm-dd` */
  readonly endDate: Ref<string>
  readonly showImage: Ref<boolean>
  /** Verifiable only: the QR code record carries a salted name hash instead of the name. */
  readonly hideNames: Ref<boolean>
  /** "I may share these fonts", for the verify page image. */
  readonly fontsShared: Ref<boolean>
  /** The verify page image is on and the design uses uploaded fonts: ask for the tick. */
  readonly needsFontTick: ComputedRef<boolean>
  readonly verifiable: ComputedRef<boolean>
  readonly extension: ComputedRef<'pdf' | 'png'>
  readonly example: ComputedRef<string>
  readonly unknown: ComputedRef<readonly string[]>
  readonly endDateError: ComputedRef<string | null>
  /** True when the browser builds a large file in memory. */
  readonly memoryNotice: ComputedRef<boolean>
  /** Verifiable only: rows whose verify link is dense or too long. */
  readonly urlIssues: ShallowRef<readonly UrlSizeIssue[]>
  /** Ready rows minus those whose link is too long. */
  readonly issueRows: ComputedRef<readonly GenerateRow[]>
  request(): IssueRequest | null
}

const SAMPLE_ID = 'K7M2Q9'

function sampleValues(design: DesignDocument): Record<string, string> {
  return Object.fromEntries(design.fields.map((field) => [field.key, field.sample ?? '']))
}

/** The options column: format, file names, end date, and what they lead to. */
export function createIssueForm(
  sources: IssueSources,
  key: Readonly<Ref<IssuerKey | null>>,
  verifiableAllowed: () => boolean,
  env: Pick<IssueEnv, 'sinkKind' | 'verifyOrigin' | 'now'> &
    Partial<Pick<IssueEnv, 'chooseFolder'>>,
): IssueForm {
  const format = ref<FormatType>(DEFAULT_ISSUE_OPTIONS.format)
  const pngScale = ref<PngScale>(DEFAULT_ISSUE_OPTIONS.pngScale)
  // Where the platform has folders, they are the default.
  const folder = ref(Boolean(env.chooseFolder))
  const fileNamePattern = ref(DEFAULT_ISSUE_OPTIONS.fileNamePattern)
  const endsOn = ref(false)
  const endDate = ref('')
  const showImage = ref(DEFAULT_ISSUE_OPTIONS.showImage)
  const hideNames = ref(DEFAULT_ISSUE_OPTIONS.hideNames)
  const fontsShared = ref(false)
  const urlIssues = shallowRef<readonly UrlSizeIssue[]>([])

  const verifiable = computed(() => verifiableAllowed() && key.value !== null)
  const needsFontTick = computed(() => {
    const design = sources.design.value?.document
    return verifiable.value && showImage.value && design !== undefined && usesUploadedFonts(design)
  })
  const extension = computed(() => fileExtension(format.value))
  const expiry = computed(() => (endsOn.value ? parseDay(endDate.value) : null))

  const example = computed(() => {
    const design = sources.design.value?.document
    if (!design) return ''
    const first = sources.rows.value?.ready[0]
    return exampleFileName({
      design,
      projectTitle: sources.projectTitle.value,
      pattern: fileNamePattern.value,
      extension: extension.value,
      row: {
        number: first?.number ?? 1,
        values: first?.values ?? sampleValues(design),
        shortId: verifiable.value ? SAMPLE_ID : '',
        issueDate: today(env.now()),
      },
    })
  })

  const unknown = computed(() => {
    const design = sources.design.value?.document
    return design ? unknownTokens(fileNamePattern.value, design) : []
  })

  const endDateError = computed(() => {
    if (!endsOn.value) return null
    const date = parseDay(endDate.value)
    if (!date) return 'Pick the end date.'
    return date < today(env.now()) ? 'The end date is before today.' : null
  })

  const blocked = computed(
    () => new Set(urlIssues.value.filter((i) => i.status === 'block').map((i) => i.number)),
  )
  const issueRows = computed(() => {
    const ready = sources.rows.value?.ready ?? []
    return blocked.value.size === 0 ? ready : ready.filter((row) => !blocked.value.has(row.number))
  })

  const memoryNotice = computed(() => inMemoryExportNotice(issueRows.value.length, env.sinkKind()))

  let check = 0
  watch(
    [verifiable, () => sources.rows.value, () => sources.design.value, expiry, hideNames],
    async () => {
      const run = ++check
      const design = sources.design.value?.document
      const rows = sources.rows.value?.ready ?? []
      if (!verifiable.value || !design || rows.length === 0) {
        urlIssues.value = []
        return
      }
      const issues = await checkVerifyUrlSizes(
        {
          kind: 'verifiable',
          design,
          rows,
          format: outputFormat(format.value, pngScale.value),
          projectTitle: sources.projectTitle.value,
          issueDate: today(env.now()),
          expiryDate: expiry.value,
          privacyMode: hideNames.value,
        },
        env.verifyOrigin,
      )
      if (run === check) urlIssues.value = issues
    },
    { immediate: true },
  )

  function request(): IssueRequest | null {
    const design = sources.design.value
    const list = sources.list.value
    if (!design || !list || endDateError.value) return null
    return {
      projectId: list.projectId,
      projectTitle: sources.projectTitle.value,
      designId: design.id,
      design: design.document,
      listId: list.id,
      rows: issueRows.value,
      photos: sources.photos.value,
      format: outputFormat(format.value, pngScale.value, folder.value),
      fileNamePattern: fileNamePattern.value,
      expiryDate: expiry.value,
      key: verifiable.value ? key.value : null,
      showImage: showImage.value,
      hideNames: verifiable.value && hideNames.value,
      fontsShared: fontsShared.value,
    }
  }

  return {
    format,
    pngScale,
    folder,
    fileNamePattern,
    endsOn,
    endDate,
    showImage,
    hideNames,
    fontsShared,
    needsFontTick,
    verifiable,
    extension,
    example,
    unknown,
    endDateError,
    memoryNotice,
    urlIssues,
    issueRows,
    request,
  }
}
