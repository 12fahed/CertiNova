import { DASHBOARD_RANGES, DIMENSIONS, type Dashboard } from '../services/metrics.ts'
import type { MetricsDimension } from '../stores/types.ts'
import { MS_PER_DAY } from '../time.ts'

// Server-rendered, no scripts, no external requests. The one <style> is allowed by its hash.
export const ADMIN_STYLE = `
:root { color-scheme: light dark; font-family: system-ui, sans-serif; line-height: 1.45; }
body { margin: 0 auto; max-width: 75rem; padding: 1.5rem; }
h1 { font-size: 1.6rem; margin: 0 0 .25rem; }
h2 { font-size: 1.2rem; margin: 2.5rem 0 .75rem; }
h3 { font-size: 1rem; margin: 0 0 .5rem; }
p { margin: .25rem 0; }
.muted { opacity: .72; }
nav { margin: 1rem 0; display: flex; gap: .75rem; }
nav a { padding: .25rem .75rem; border: 1px solid; border-radius: .5rem; }
nav a[aria-current] { font-weight: 700; text-decoration: none; }
.stats { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); }
.stat { border: 1px solid #8886; border-radius: .75rem; padding: .75rem 1rem; }
.stat strong { display: block; font-size: 1.5rem; font-variant-numeric: tabular-nums; }
.grid { display: grid; gap: 1.5rem; grid-template-columns: repeat(auto-fit, minmax(17rem, 1fr)); }
table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
caption { text-align: left; font-weight: 600; padding-bottom: .25rem; }
th, td { padding: .2rem .5rem; text-align: left; border-bottom: 1px solid #8884; }
th[scope=col] { font-size: .85rem; }
.n { text-align: right; white-space: nowrap; }
.bar { width: 100%; min-width: 4rem; height: .75rem; display: block; }
.bar rect { fill: #3b82f6; }
.scroll { max-height: 32rem; overflow: auto; }
`

export const DIMENSION_LABELS: Readonly<Record<MetricsDimension, string>> = {
  platform: 'Platform',
  os: 'OS family',
  version: 'App version',
  format: 'Format',
}

const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  )

/** Digits grouped with commas, the same in every locale. */
export const formatCount = (value: number): string =>
  String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

export const isoDay = (day: number): string => new Date(day * MS_PER_DAY).toISOString().slice(0, 10)

const isoTime = (ms: number): string => `${new Date(ms).toISOString().slice(0, 16)} UTC`

function bar(value: number, max: number): string {
  const width = max > 0 ? Math.max(value > 0 ? 0.5 : 0, (value / max) * 100) : 0
  return `<svg class="bar" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect width="${width.toFixed(2)}" height="10"></rect></svg>`
}

interface Column<T> {
  readonly label: string
  readonly cell: (row: T) => string
  readonly numeric?: boolean
  /** Draws a bar for this value, scaled to the largest in the table. */
  readonly bar?: (row: T) => number
}

function table<T>(caption: string, rows: readonly T[], columns: readonly Column<T>[]): string {
  const head = columns
    .map((column) => {
      const th = `<th scope="col"${column.numeric ? ' class="n"' : ''}>${escapeHtml(column.label)}</th>`
      return column.bar ? `${th}<th scope="col"><span class="muted">Chart</span></th>` : th
    })
    .join('')
  const max = new Map(
    columns
      .filter((column) => column.bar)
      .map((column) => [column, Math.max(0, ...rows.map((row) => column.bar!(row)))]),
  )
  const body =
    rows.length === 0
      ? `<tr><td colspan="${columns.length + max.size}" class="muted">No data yet.</td></tr>`
      : rows
          .map((row) => {
            const cells = columns.map((column, index) => {
              const text = escapeHtml(column.cell(row))
              const cell =
                index === 0
                  ? `<th scope="row">${text}</th>`
                  : `<td${column.numeric ? ' class="n"' : ''}>${text}</td>`
              return column.bar ? `${cell}<td>${bar(column.bar(row), max.get(column)!)}</td>` : cell
            })
            return `<tr>${cells.join('')}</tr>`
          })
          .join('')
  return `<table><caption>${escapeHtml(caption)}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

export function renderDashboard(data: Dashboard): string {
  const certificates = sum(data.days.map((day) => day.certificates))
  const runs = sum(data.days.map((day) => day.runs))
  const thisMonth = data.months.at(-1)
  const yesterday = data.days[1]
  const rollup = data.lastRun
    ? `Totals last rolled up ${isoTime(data.lastRun.ranAt)}, covering ${isoDay(data.lastRun.fromDay)} to ${isoDay(data.lastRun.toDay)}.`
    : 'Totals have not been rolled up yet. They update nightly.'

  const nav = DASHBOARD_RANGES.map((range) =>
    range === data.range
      ? `<a href="?days=${range}" aria-current="page">Last ${range} days</a>`
      : `<a href="?days=${range}">Last ${range} days</a>`,
  ).join('')

  const stat = (label: string, value: number) =>
    `<div class="stat"><span class="muted">${escapeHtml(label)}</span><strong>${formatCount(value)}</strong></div>`

  const splits = DIMENSIONS.map((dimension) =>
    table(DIMENSION_LABELS[dimension], data.generated[dimension], [
      { label: DIMENSION_LABELS[dimension], cell: (row) => row.value },
      {
        label: 'Certificates',
        cell: (row) => formatCount(row.certificates),
        numeric: true,
        bar: (row) => row.certificates,
      },
      { label: 'Runs', cell: (row) => formatCount(row.events), numeric: true },
    ]),
  ).join('')

  const installSplits = DIMENSIONS.map((dimension) =>
    table(
      dimension === 'format' ? 'Format (installs that generated it)' : DIMENSION_LABELS[dimension],
      data.installs[dimension],
      [
        { label: DIMENSION_LABELS[dimension], cell: (row) => row.value },
        {
          label: 'Installs',
          cell: (row) => formatCount(row.installs),
          numeric: true,
          bar: (row) => row.installs,
        },
      ],
    ),
  ).join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Usage · CertiNova</title>
<style>${ADMIN_STYLE}</style>
</head>
<body>
<header>
<h1>CertiNova usage</h1>
<p class="muted">Anonymous counts (ADR 019). Days and months are UTC. ${escapeHtml(rollup)}</p>
<nav aria-label="Range">${nav}</nav>
</header>
<main>
<section aria-labelledby="summary">
<h2 id="summary">Last ${data.range} days</h2>
<div class="stats">
${stat('Certificates generated', certificates)}
${stat('Generate runs', runs)}
${stat('Active installs yesterday', yesterday?.installs ?? 0)}
${stat(`Active installs in ${thisMonth?.month ?? ''}`, thisMonth?.installs ?? 0)}
</div>
</section>
<section aria-labelledby="per-day">
<h2 id="per-day">Per day</h2>
<div class="scroll">
${table('Certificates and active installs per day, newest first', data.days, [
  { label: 'Day', cell: (row) => isoDay(row.day) },
  {
    label: 'Certificates',
    cell: (row) => formatCount(row.certificates),
    numeric: true,
    bar: (row) => row.certificates,
  },
  { label: 'Runs', cell: (row) => formatCount(row.runs), numeric: true },
  {
    label: 'Active installs',
    cell: (row) => formatCount(row.installs),
    numeric: true,
    bar: (row) => row.installs,
  },
])}
</div>
</section>
<section aria-labelledby="per-month">
<h2 id="per-month">Per month</h2>
${table('Certificates and active installs per month, last 12 months', data.months, [
  { label: 'Month', cell: (row) => row.month },
  {
    label: 'Certificates',
    cell: (row) => formatCount(row.certificates),
    numeric: true,
    bar: (row) => row.certificates,
  },
  { label: 'Runs', cell: (row) => formatCount(row.runs), numeric: true },
  {
    label: 'Active installs',
    cell: (row) => formatCount(row.installs),
    numeric: true,
    bar: (row) => row.installs,
  },
])}
</section>
<section aria-labelledby="generated-split">
<h2 id="generated-split">Certificates by platform, OS, version and format (last ${data.range} days)</h2>
<div class="grid">${splits}</div>
</section>
<section aria-labelledby="installs-split">
<h2 id="installs-split">Active installs in ${escapeHtml(data.installMonth)} by platform, OS, version and format</h2>
<div class="grid">${installSplits}</div>
</section>
</main>
</body>
</html>
`
}

let styleHash: string | null = null

/** CSP that allows only the page's own stylesheet. */
export async function adminCsp(): Promise<string> {
  if (!styleHash) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ADMIN_STYLE))
    styleHash = btoa(String.fromCharCode(...new Uint8Array(digest)))
  }
  return [
    "default-src 'none'",
    `style-src 'sha256-${styleHash}'`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ')
}
