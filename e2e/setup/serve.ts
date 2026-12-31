// A static server that applies the build's Cloudflare Pages `_headers` file, so the E2E run gets
// the real CSP and security headers. It adds a report-uri to the CSP to catch violations that no
// page event shows (workers), and keeps them for the global teardown.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { headersFor, parseHeadersFile, type HeaderRule } from '@certinova/headers'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.pdf': 'application/pdf',
}

export const REPORT_PATH = '/__csp-report'

export interface StaticSite {
  readonly server: Server
  /** CSP violation reports the browsers sent. */
  readonly reports: string[]
  close(): Promise<void>
}

/**
 * `spa`: unknown paths get index.html (the web app and the verify page).
 * `site`: unknown paths get 404.html with status 404, like Pages (VitePress).
 */
export function serveStatic(dir: string, port: number, mode: 'spa' | 'site'): Promise<StaticSite> {
  const root = resolve(dir)
  const rules: HeaderRule[] = parseHeadersFile(readFileSync(join(root, '_headers'), 'utf8'))
  const reports: string[] = []

  const resolveFile = (pathname: string): { file: string; status: number } => {
    const safe = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '')
    for (const candidate of [safe, `${safe}.html`, join(safe, 'index.html')]) {
      const file = join(root, candidate)
      if (!file.startsWith(root + sep) && file !== root) continue
      if (existsSync(file) && statSync(file).isFile()) return { file, status: 200 }
    }
    if (mode === 'spa') return { file: join(root, 'index.html'), status: 200 }
    return { file: join(root, '404.html'), status: 404 }
  }

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    if (url.pathname === REPORT_PATH) {
      let body = ''
      request.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')))
      request.on('end', () => {
        reports.push(body)
        response.writeHead(204).end()
      })
      return
    }
    const { file, status } = resolveFile(url.pathname)
    const headers: Record<string, string> = {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    }
    for (const [name, value] of headersFor(rules, url.pathname)) headers[name.toLowerCase()] = value
    const csp = headers['content-security-policy']
    if (csp) headers['content-security-policy'] = `${csp}; report-uri ${REPORT_PATH}`
    response.writeHead(status, headers)
    createReadStream(file).pipe(response)
  })

  return new Promise((done, fail) => {
    server.once('error', fail)
    server.listen(port, 'localhost', () =>
      done({
        server,
        reports,
        close: () => new Promise((closed) => server.close(() => closed())),
      }),
    )
  })
}
