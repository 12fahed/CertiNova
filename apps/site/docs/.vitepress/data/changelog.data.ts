import { createMarkdownRenderer, defineLoader, type SiteConfig } from 'vitepress'
import {
  adaptReleaseHtml,
  formatReleaseDate,
  loadReleaseNotes,
  releaseAnchor,
  RELEASES_DIR,
  type Platform,
} from '../../../lib/release-notes.ts'

export interface ChangelogRelease {
  version: string
  anchor: string
  date: string
  dateLabel: string
  platforms: Platform[]
  highlights: string[]
  draft: boolean
  html: string
}

declare const data: ChangelogRelease[]
export { data }

export default defineLoader({
  watch: ['../../../../../releases/*.md'],
  async load(): Promise<ChangelogRelease[]> {
    const config = (globalThis as { VITEPRESS_CONFIG?: SiteConfig }).VITEPRESS_CONFIG
    if (!config) throw new Error('changelog.data.ts must run inside VitePress')
    const md = await createMarkdownRenderer(
      config.srcDir,
      config.markdown,
      config.site.base,
      config.logger,
    )
    // Drafts show in `vitepress dev` only.
    const includeDrafts = process.env['NODE_ENV'] !== 'production'
    return loadReleaseNotes(RELEASES_DIR, { includeDrafts }).map((note) => ({
      version: note.version,
      anchor: releaseAnchor(note.version),
      date: note.date,
      dateLabel: formatReleaseDate(note.date),
      platforms: note.platforms,
      highlights: note.highlights,
      draft: note.draft,
      html: adaptReleaseHtml(md.render(note.body)),
    }))
  },
})
