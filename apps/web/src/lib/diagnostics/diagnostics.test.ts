import { describe, expect, it, vi } from 'vitest'
import { capabilitiesFor } from '@/lib/capabilities.ts'
import { browserName } from './browser.ts'
import { createErrorLog, followAppErrors } from './error-log.ts'
import { formatDiagnosticReport, type DiagnosticFacts } from './report.ts'
import { scrubText } from './scrub.ts'

describe('scrubText', () => {
  it('removes emails, links, fragments and tokens', () => {
    expect(scrubText('No account for pat.lee+certs@example.test here')).toBe(
      'No account for [email] here',
    )
    expect(scrubText('GET https://api.example.test/v1/keys?token=abc failed')).toBe(
      'GET [url] failed',
    )
    expect(scrubText(`Bad link #${'a'.repeat(40)}.${'b'.repeat(20)}`)).toBe('Bad link [fragment]')
    expect(scrubText(`Bearer eyJ${'x'.repeat(20)}.${'y'.repeat(30)}.${'z'.repeat(20)}`)).toBe(
      'Bearer [token]',
    )
    expect(scrubText(`key ${'0f'.repeat(16)} unknown`)).toBe('key [token] unknown')
    expect(scrubText(`session ${'ab12'.repeat(6)} expired`)).toBe('session [token] expired')
  })

  it('removes IDs, paths, quoted text, names and phone numbers', () => {
    expect(scrubText('Project 0190f000-0000-7000-8000-0000000000b2 not found')).toBe(
      'Project [id] not found',
    )
    expect(scrubText('Cannot read /home/someone/files/list.csv')).toBe('Cannot read [path]')
    expect(scrubText('Cannot read C:\\Users\\someone\\list.csv')).toBe('Cannot read [path]')
    expect(scrubText('Design “Winter Gala” is locked')).toBe('Design [text] is locked')
    expect(scrubText('Row "asha" has no course')).toBe('Row [text] has no course')
    expect(scrubText("Field 'grade' is missing, can't draw")).toBe(
      "Field [text] is missing, can't draw",
    )
    expect(scrubText('Awarded to Asha Rao today')).toBe('Awarded to [name] today')
    expect(scrubText('Call +91 98765 43210 now')).toBe('Call [number] now')
  })

  it('keeps ordinary messages and caps the length', () => {
    expect(scrubText('The server cannot be reached')).toBe('The server cannot be reached')
    expect(scrubText('Failed to fetch')).toBe('Failed to fetch')
    expect(scrubText('word '.repeat(200))).toHaveLength(300)
  })
})

describe('error log', () => {
  it('keeps the last entries with a code and a scrubbed message', () => {
    let time = 1000
    const log = createErrorLog(2, () => time++)
    log.record(new Error('first'))
    log.record(Object.assign(new Error('Sign in first'), { code: 'unauthenticated' }))
    log.record(new TypeError('Missing pat@example.test'))
    expect(log.entries()).toEqual([
      { time: 1001, code: 'unauthenticated', message: 'Sign in first' },
      { time: 1002, code: 'TypeError', message: 'Missing [email]' },
    ])
    log.record({ reason: 'owns_shared_teams', code: 'conflict', message: 'x' })
    expect(log.entries().at(-1)?.code).toBe('owns_shared_teams')
    log.record('plain text')
    expect(log.entries().at(-1)).toMatchObject({ code: null, message: 'plain text' })
    log.clear()
    expect(log.entries()).toEqual([])
  })

  it('follows Vue and window errors', () => {
    const log = createErrorLog()
    const app = { config: {} as { errorHandler?: (error: unknown) => void } }
    const listeners = new Map<string, (event: unknown) => void>()
    const target = {
      addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
    }
    const console = vi.spyOn(globalThis.console, 'error').mockImplementation(() => undefined)
    followAppErrors(app as never, log, target as never)
    app.config.errorHandler!(new Error('render failed'))
    listeners.get('error')!({ error: new RangeError('bad size'), message: 'x' })
    listeners.get('unhandledrejection')!({ reason: new Error('lost') })
    expect(log.entries().map((e) => e.message)).toEqual(['render failed', 'bad size', 'lost'])
    expect(console).toHaveBeenCalledOnce()
    console.mockRestore()
  })
})

describe('browserName', () => {
  it('names the browser and its major version only', () => {
    const chrome =
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.7339.80 Safari/537.36'
    expect(browserName({ userAgent: chrome })).toBe('Chrome 140')
    expect(browserName({ userAgent: `${chrome} Edg/140.0.1.2` })).toBe('Edge 140')
    expect(
      browserName({
        userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0',
      }),
    ).toBe('Firefox 146')
    expect(
      browserName({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
      }),
    ).toBe('Safari 18')
    expect(
      browserName({
        userAgent: chrome,
        userAgentData: {
          brands: [
            { brand: 'Not.A/Brand', version: '99' },
            { brand: 'Microsoft Edge', version: '141' },
          ],
        },
      }),
    ).toBe('Edge 141')
    expect(browserName({})).toBe('Unknown')
  })
})

describe('formatDiagnosticReport', () => {
  const facts: DiagnosticFacts = {
    generatedAt: new Date(Date.UTC(2027, 0, 5, 9, 30)),
    app: { version: '2.0.0', mode: 'production' },
    browser: 'Chrome 140',
    os: 'linux',
    online: true,
    crossOriginIsolated: false,
    workers: true,
    threads: 8,
    ed25519: true,
    missingFeatures: [],
    storage: {
      persisted: true,
      usage: 1_250_000,
      quota: 2_000_000_000,
      database: 'open',
      schemaVersion: 7,
    },
    capabilities: capabilitiesFor('web', 'signed-in'),
    accountsConfigured: true,
    directoryConfigured: false,
    signedIn: true,
    workspace: 'team',
    counts: { workspaces: 1, projects: 3, designs: 4, lists: 2, batches: 5 },
    errors: [
      { time: Date.UTC(2027, 0, 5, 9, 29), code: 'not-found', message: 'Project [id] gone' },
    ],
  }

  it('writes the facts as plain text', () => {
    const text = formatDiagnosticReport(facts)
    expect(text).toContain('Version: 2.0.0')
    expect(text).toContain('Build: production')
    expect(text).toContain('Capabilities: signIn, teams, verifiableCertificates, plainQr')
    expect(text).toContain('Browser: Chrome 140')
    expect(text).toContain('Workers: yes (8 threads)')
    expect(text).toContain('Persistent storage: granted')
    expect(text).toContain('Used: 1.3 MB of 2 GB')
    expect(text).toContain('Schema version: 7')
    expect(text).toContain('Directory configured: no')
    expect(text).toContain('Open workspace: team')
    expect(text).toContain(
      '1 personal workspace, 3 projects, 4 designs, 2 recipient lists, 5 batches',
    )
    expect(text).toContain('2027-01-05T09:29:00.000Z [not-found] Project [id] gone')
  })

  it('says unknown and none when facts are missing', () => {
    const text = formatDiagnosticReport({
      ...facts,
      capabilities: null,
      ed25519: null,
      storage: {
        persisted: null,
        usage: null,
        quota: null,
        database: 'unknown',
        schemaVersion: null,
      },
      workspace: null,
      counts: null,
      errors: [],
      missingFeatures: ['opfs'],
    })
    expect(text).toContain('Platform: unknown')
    expect(text).toContain('Web Crypto Ed25519: unknown')
    expect(text).toContain('Missing features: opfs')
    expect(text).toContain('Used: unknown of unknown')
    expect(text).toContain('Open workspace: none')
    expect(text).toContain('Recent errors (0)\n  none')
  })
})
