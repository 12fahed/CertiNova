import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { headerRules, policyInput, writeHeaders } from './build.ts'
import { inlineHashes, runtimeStyleHashes, serializeCsp, sha256Source } from './csp.ts'
import { headersFor, parseHeadersFile, renderHeadersFile } from './headers-file.ts'
import { cspFor, desktopCsp, permissionsPolicy, securityHeaders } from './policies.ts'

// SHA-256 of the empty string, base64.
const EMPTY_HASH = "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='"

const PRODUCTION = {
  VITE_SUPABASE_URL: 'https://project.supabase.co/',
  VITE_SUPABASE_ANON_KEY: 'YOUR_ANON_KEY',
  VITE_DIRECTORY_URL: 'https://directory.example.org/v1',
  VITE_TURNSTILE_SITE_KEY: 'YOUR_SITE_KEY',
  VITE_VERIFY_ORIGIN: 'https://verify.example.org',
}

const csp = (app: 'web' | 'verify' | 'site', env: Record<string, string>) =>
  serializeCsp(cspFor(app, policyInput(app, env, [EMPTY_HASH])))

describe('inline script hashes', () => {
  it('hashes inline scripts and skips external scripts and data blocks', () => {
    const html = `<head><script></script><script src="/a.js"></script>
      <script type="application/json">{}</script><script nomodule>x()</script>
      <script type="module"></script></head>`
    expect(inlineHashes(html, 'script')).toEqual([
      EMPTY_HASH,
      "'sha256-D6IGS8VMvCoyaR/l0h9tERrBTATY01CoPS7l6xDv0kI='",
    ])
  })
})

describe('runtime style hashes', () => {
  it('finds the reka-ui and VueUse style texts in built scripts', () => {
    const reka =
      ' /* Hide scrollbars cross-browser */ [data-reka-viewport] { scrollbar-width:none; } '
    const vueuse =
      '*,*::before,*::after{-webkit-transition:none!important;transition:none!important}'
    const script = `P(\`${reka}\`,-1);const Pf="${vueuse}";x('other')`
    expect(runtimeStyleHashes(script)).toEqual([sha256Source(reka), sha256Source(vueuse)])
    expect(runtimeStyleHashes('const a = "plain"')).toEqual([])
  })
})

describe('content security policy', () => {
  it('web: Supabase over HTTPS and WebSocket, the directory, Sheets and Turnstile', () => {
    expect(csp('web', PRODUCTION)).toBe(
      [
        "default-src 'none'",
        "base-uri 'none'",
        "object-src 'none'",
        "frame-ancestors 'none'",
        "form-action 'self'",
        `script-src 'self' ${EMPTY_HASH} 'wasm-unsafe-eval' https://challenges.cloudflare.com`,
        "style-src 'self'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "connect-src 'self' data: https://project.supabase.co wss://project.supabase.co https://directory.example.org https://docs.google.com https://*.googleusercontent.com",
        "worker-src 'self'",
        'frame-src https://challenges.cloudflare.com',
        'upgrade-insecure-requests',
      ].join('; '),
    )
  })

  it('allows the runtime <style> elements by hash, never inline styles in general', () => {
    const policy = serializeCsp(cspFor('web', policyInput('web', {}, [], ["'sha256-AAAA'"])))
    expect(policy).toContain("style-src 'self' 'sha256-AAAA';")
    expect(policy).not.toContain('unsafe-inline')
  })

  it('web without accounts has no Supabase or Turnstile, even with a site key', () => {
    const policy = csp('web', { VITE_TURNSTILE_SITE_KEY: 'YOUR_SITE_KEY' })
    expect(policy).not.toMatch(/supabase|challenges|frame-src|directory/)
    expect(policy).toContain("connect-src 'self' data: https://docs.google.com")
  })

  it('verify: only the directory, wasm and its own workers', () => {
    const policy = csp('verify', PRODUCTION)
    expect(policy).toContain("connect-src 'self' https://directory.example.org;")
    expect(policy).toContain(`script-src 'self' ${EMPTY_HASH} 'wasm-unsafe-eval';`)
    expect(policy).not.toMatch(/supabase|google|challenges/)
  })

  it('site: the analytics hosts only with a token', () => {
    const off = csp('site', {})
    expect(off).toMatch(/^default-src 'self';/)
    expect(off).toContain("frame-src 'none'; worker-src 'none'; media-src 'none'")
    expect(off).toContain("style-src-attr 'unsafe-inline'")
    expect(off).not.toContain('cloudflareinsights')
    expect(off).not.toContain('wasm-unsafe-eval')
    const on = csp('site', { CF_WEB_ANALYTICS_TOKEN: 'YOUR_TOKEN' })
    expect(on).toContain(`script-src 'self' ${EMPTY_HASH} https://static.cloudflareinsights.com;`)
    expect(on).toContain("connect-src 'self' https://cloudflareinsights.com;")
  })

  it('desktop: the web policy without accounts, plus the Tauri IPC', () => {
    const policy = serializeCsp(
      desktopCsp({
        inlineScripts: [],
        runtimeStyles: [EMPTY_HASH],
        directoryUrl: PRODUCTION.VITE_DIRECTORY_URL,
      }),
    )
    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval'")
    expect(policy).toContain(`style-src 'self' ${EMPTY_HASH}`)
    expect(policy).toContain(
      "connect-src 'self' data: ipc: http://ipc.localhost https://directory.example.org https://docs.google.com",
    )
    expect(policy).not.toContain('supabase')
    expect(policy).not.toContain('upgrade-insecure-requests')
    expect(policy).toContain("frame-ancestors 'none'")
  })

  it('refuses a malformed URL', () => {
    expect(() => csp('verify', { VITE_DIRECTORY_URL: 'not a url' })).toThrow(/VITE_DIRECTORY_URL/)
    expect(() => csp('verify', { VITE_DIRECTORY_URL: 'ftp://x.example' })).toThrow(/http/)
  })
})

describe('other security headers', () => {
  it('lets only verify use the camera', () => {
    expect(permissionsPolicy('verify')).toContain('camera=(self)')
    expect(permissionsPolicy('web')).toContain('camera=()')
    expect(permissionsPolicy('web')).toContain('microphone=()')
  })

  it('sends no referrer from verify', () => {
    expect(securityHeaders('verify')['Referrer-Policy']).toBe('no-referrer')
    expect(securityHeaders('web')['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
    expect(securityHeaders('site')).toMatchObject({
      'Cross-Origin-Opener-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
    })
  })
})

describe('_headers file', () => {
  const rules = headerRules('site', cspFor('site', policyInput('site', {}, [])))

  it('round-trips through the Pages format', () => {
    expect(parseHeadersFile(renderHeadersFile(rules, 'a comment'))).toEqual(
      rules.map((rule) => ({ detach: [], ...rule })),
    )
  })

  it('caches hashed assets for a year and revalidates everything else', () => {
    const rendered = parseHeadersFile(renderHeadersFile(rules))
    const page = headersFor(rendered, '/guide/getting-started')
    expect(page.get('cache-control')).toBe('no-cache')
    expect(page.get('content-security-policy')).toContain("object-src 'none'")
    for (const path of ['/assets/app.abc123.js', '/og/index.0123.png']) {
      const asset = headersFor(rendered, path)
      expect(asset.get('cache-control')).toBe('public, max-age=31536000, immutable')
      expect(asset.get('x-content-type-options')).toBe('nosniff')
    }
  })

  it('joins a header repeated across rules, as Pages does', () => {
    const joined = headersFor(
      [
        { path: '/*', headers: { 'X-Robots-Tag': 'noindex' } },
        { path: '/:page/x', headers: { 'x-robots-tag': 'nosnippet' } },
      ],
      '/a/x',
    )
    expect(joined.get('x-robots-tag')).toBe('noindex, nosnippet')
  })

  it('refuses lines Pages would reject', () => {
    expect(() =>
      renderHeadersFile([{ path: '/*', headers: { 'X-Long': 'x'.repeat(2000) } }]),
    ).toThrow(/longer than 2000/)
  })
})

describe('writeHeaders', () => {
  let dir: string | undefined
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  it('hashes the inline scripts of every built page', () => {
    dir = mkdtempSync(join(tmpdir(), 'certinova-headers-'))
    mkdirSync(join(dir, 'guide'))
    writeFileSync(join(dir, 'index.html'), '<script></script>')
    writeFileSync(join(dir, 'guide', 'a.html'), '<script nomodule>x()</script><script></script>')
    const { text, file } = writeHeaders('site', dir, {})
    expect(readFileSync(file, 'utf8')).toBe(text)
    const policy = parseHeadersFile(text)[0]!.headers['Content-Security-Policy']!
    expect(policy).toContain(
      `script-src 'self' ${EMPTY_HASH} 'sha256-D6IGS8VMvCoyaR/l0h9tERrBTATY01CoPS7l6xDv0kI='`,
    )
    expect(text.startsWith('# Generated at build')).toBe(true)
  })
})
