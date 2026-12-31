import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { desktopCsp, serializeCsp } from '@certinova/headers'
import { buildCsp } from '../scripts/tauri.ts'

const tauri = (path: string) => new URL(`../src-tauri/${path}`, import.meta.url)
const config = JSON.parse(readFileSync(tauri('tauri.conf.json'), 'utf8'))
const commandsIn = (text: string) => [...text.matchAll(/"([a-z_]+)",/g)].map((m) => m[1])

describe('tauri config', () => {
  it('keeps the base CSP of @certinova/headers', () => {
    expect(config.app.security.csp).toBe(serializeCsp(desktopCsp({ inlineScripts: [] })))
  })

  it('allows exactly the commands the app registers, and nothing else', () => {
    const commands = commandsIn(readFileSync(tauri('build.rs'), 'utf8'))
    const registered = [
      ...readFileSync(tauri('src/lib.rs'), 'utf8').matchAll(
        /\b(?:sql|files|fonts|updates)::([a-z_]+),/g,
      ),
    ].map((m) => m[1])
    const capability = JSON.parse(readFileSync(tauri('capabilities/main.json'), 'utf8'))
    expect(registered.sort()).toEqual([...commands].sort())
    expect(capability.permissions.sort()).toEqual(
      commands.map((c) => `allow-${c!.replaceAll('_', '-')}`).sort(),
    )
  })

  it('checks signed updates from the desktop releases on GitHub', () => {
    expect(config.plugins.updater).toMatchObject({
      endpoints: ['https://github.com/12fahed/CertiNova/releases/latest/download/latest.json'],
      requireSignedVersion: true,
    })
    expect(config.plugins.updater.dangerousInsecureTransportProtocol).toBeUndefined()
  })

  it('packages for the project, per user on Windows, without personal details', () => {
    expect(config.bundle.publisher).toBe('The CertiNova project')
    expect(config.bundle.homepage).toBe('https://github.com/12fahed/CertiNova')
    expect(config.bundle.windows.nsis.installMode).toBe('currentUser')
    for (const key of ['publisher', 'copyright', 'homepage', 'longDescription']) {
      expect(config.bundle[key]).not.toContain('@')
    }
  })

  it('adds the directory and the runtime style hashes in release builds', () => {
    const dist = mkdtempSync(join(tmpdir(), 'certinova-dist-'))
    try {
      mkdirSync(join(dist, 'assets'))
      writeFileSync(join(dist, 'assets', 'a.js'), 'const s = "/* Hide scrollbars cross-browser */"')
      const csp = buildCsp(dist, { VITE_DIRECTORY_URL: 'https://directory.example.org/v1' })
      expect(csp).toMatch(/style-src 'self' 'sha256-[^']+'/)
      expect(csp).toContain('ipc: http://ipc.localhost https://directory.example.org')
    } finally {
      rmSync(dist, { recursive: true, force: true })
    }
  })
})
