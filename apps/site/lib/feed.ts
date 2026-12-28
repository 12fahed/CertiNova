import { releaseAnchor, type ReleaseNote } from './release-notes.ts'

export interface FeedEntry {
  note: Pick<ReleaseNote, 'version' | 'date' | 'platforms'>
  /** The release notes rendered to HTML. */
  html: string
}

export interface FeedOptions {
  siteUrl: string
  entries: readonly FeedEntry[]
}

export const FEED_PATH = '/changelog.xml'

/** Used as the feed's updated time when there are no releases yet, so builds stay reproducible. */
const EMPTY_FEED_UPDATED = '2026-01-01T00:00:00Z'

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

const platformLabel = (platforms: readonly string[]) =>
  platforms.map((p) => (p === 'web' ? 'Web' : 'Desktop')).join(' and ')

/** An Atom feed of releases. Entries are expected newest first. */
export function buildAtomFeed({ siteUrl, entries }: FeedOptions): string {
  const changelog = `${siteUrl}/changelog`
  const updated = entries[0] ? `${entries[0].note.date}T00:00:00Z` : EMPTY_FEED_UPDATED
  const items = entries.map(({ note, html }) => {
    const link = `${changelog}#${releaseAnchor(note.version)}`
    return [
      '  <entry>',
      `    <id>${escapeXml(link)}</id>`,
      `    <title>CertiNova ${escapeXml(note.version)} (${platformLabel(note.platforms)})</title>`,
      `    <link rel="alternate" type="text/html" href="${escapeXml(link)}"/>`,
      `    <updated>${note.date}T00:00:00Z</updated>`,
      `    <content type="html">${escapeXml(html)}</content>`,
      '  </entry>',
    ].join('\n')
  })
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>${escapeXml(changelog)}</id>`,
    '  <title>CertiNova releases</title>',
    '  <subtitle>New versions of the CertiNova web and desktop apps.</subtitle>',
    `  <link rel="alternate" type="text/html" href="${escapeXml(changelog)}"/>`,
    `  <link rel="self" type="application/atom+xml" href="${escapeXml(siteUrl + FEED_PATH)}"/>`,
    `  <updated>${updated}</updated>`,
    '  <author><name>The CertiNova project</name></author>',
    ...items,
    '</feed>',
    '',
  ].join('\n')
}
