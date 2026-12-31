import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkBuilt, checkSource, isUpdaterKey, tagVersion } from '../scripts/release-check.ts'
import { builtDebs, renamePackage } from '../scripts/tauri.ts'
import { updaterManifest } from '../scripts/updater-manifest.ts'

// A well-formed key of no use: zero key ID, a key of A's.
const KEY = Buffer.from(
  `untrusted comment: minisign public key: 0000000000000000\nRW${'A'.repeat(54)}\n`,
).toString('base64')

const files = (overrides: { version?: string; cargo?: string; pubkey?: string } = {}) => ({
  packageJson: JSON.stringify({ version: overrides.version ?? '2.1.0' }),
  cargoToml:
    overrides.cargo ??
    '[package]\nname = "certinova-desktop"\nversion = "2.1.0"\n\n[features]\nsmoke = []\n',
  tauriConfig: JSON.stringify({
    plugins: { updater: { pubkey: overrides.pubkey ?? KEY, requireSignedVersion: true } },
  }),
})

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'certinova-release-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('release check', () => {
  it('reads desktop tags only', () => {
    expect(tagVersion('desktop-v2.1.0')).toBe('2.1.0')
    expect(tagVersion('desktop-v2.1.0-beta.1')).toBe('2.1.0-beta.1')
    expect(tagVersion('v2.1.0')).toBeNull()
    expect(tagVersion('desktop-v2.1')).toBeNull()
  })

  it('accepts a matching tag, versions and a real key', () => {
    expect(checkSource('desktop-v2.1.0', files())).toEqual([])
  })

  it('fails on the placeholder key, a version mismatch and a default smoke feature', () => {
    const problems = checkSource(
      'desktop-v2.2.0',
      files({
        pubkey: 'PLACEHOLDER: the updater public key goes here',
        cargo: '[package]\nversion = "2.0.0"\n\n[features]\ndefault = ["smoke"]\nsmoke = []\n',
      }),
    )
    expect(problems).toEqual([
      'The tag says 2.2.0 but apps/desktop/package.json says 2.1.0.',
      'src-tauri/Cargo.toml has version "2.0.0"; set it to "2.1.0" too.',
      'The smoke feature must not be a default feature.',
      expect.stringContaining('still the placeholder'),
    ])
  })

  it('knows a minisign public key', () => {
    expect(isUpdaterKey(KEY)).toBe(true)
    expect(isUpdaterKey('PLACEHOLDER')).toBe(false)
    expect(isUpdaterKey(Buffer.from('untrusted comment: other\nRW').toString('base64'))).toBe(false)
    expect(isUpdaterKey(undefined)).toBe(false)
  })

  it('finds test hooks left in built files', () => {
    mkdirSync(join(dir, 'assets'))
    writeFileSync(join(dir, 'assets', 'index.js'), 'console.log("app")')
    writeFileSync(join(dir, 'app'), 'bin\0CERTINOVA_SMOKE_DIR\0')
    expect(checkBuilt([join(dir, 'assets')])).toEqual([])
    expect(checkBuilt([dir])).toEqual([
      `${join(dir, 'app')} contains CERTINOVA_SMOKE_DIR: a test hook is built in.`,
    ])
  })
})

describe('updater manifest', () => {
  const signed = [
    { file: 'CertiNova_2.1.0_amd64.AppImage', signature: 'c2lnLWxpbnV4\n' },
    { file: 'CertiNova_2.1.0_x64-setup.exe', signature: 'c2lnLXdpbmRvd3M=' },
  ]

  it('points every platform at the signed installer of the release', () => {
    const manifest = updaterManifest('2.1.0', '\nFaster.\n', signed, new Date(Date.UTC(2027, 1, 1)))
    expect(manifest).toEqual({
      version: '2.1.0',
      notes: 'Faster.',
      pub_date: '2027-02-01T00:00:00.000Z',
      platforms: {
        'linux-x86_64-appimage': {
          signature: 'c2lnLWxpbnV4',
          url: 'https://github.com/12fahed/CertiNova/releases/download/desktop-v2.1.0/CertiNova_2.1.0_amd64.AppImage',
        },
        'linux-x86_64': {
          signature: 'c2lnLWxpbnV4',
          url: 'https://github.com/12fahed/CertiNova/releases/download/desktop-v2.1.0/CertiNova_2.1.0_amd64.AppImage',
        },
        'windows-x86_64-nsis': {
          signature: 'c2lnLXdpbmRvd3M=',
          url: 'https://github.com/12fahed/CertiNova/releases/download/desktop-v2.1.0/CertiNova_2.1.0_x64-setup.exe',
        },
        'windows-x86_64': {
          signature: 'c2lnLXdpbmRvd3M=',
          url: 'https://github.com/12fahed/CertiNova/releases/download/desktop-v2.1.0/CertiNova_2.1.0_x64-setup.exe',
        },
      },
    })
  })

  it('refuses a missing installer or another version', () => {
    const now = new Date(0)
    expect(() => updaterManifest('2.1.0', 'x', signed.slice(0, 1), now)).toThrow(/found 0/)
    expect(() => updaterManifest('2.2.0', 'x', signed, now)).toThrow(/not version 2.2.0/)
  })
})

describe('debian package', () => {
  it('renames the package in the control file', () => {
    const control = 'Package: certi-nova\nVersion: 2.1.0\nMaintainer: The CertiNova project\n'
    expect(renamePackage(control, 'certinova')).toBe(
      'Package: certinova\nVersion: 2.1.0\nMaintainer: The CertiNova project\n',
    )
    expect(() => renamePackage('Version: 1\n', 'certinova')).toThrow()
  })

  it('finds the packages this build wrote', () => {
    const release = join(dir, 'release', 'bundle', 'deb')
    const cross = join(dir, 'x86_64-unknown-linux-gnu', 'debug', 'bundle', 'deb')
    mkdirSync(release, { recursive: true })
    mkdirSync(cross, { recursive: true })
    writeFileSync(join(release, 'CertiNova_2.1.0_amd64.deb'), '')
    writeFileSync(join(cross, 'CertiNova_2.1.0_amd64.deb'), '')
    writeFileSync(join(release, 'old.deb'), '')
    utimesSync(join(release, 'old.deb'), new Date(1000), new Date(1000))
    expect(builtDebs(dir, 5000).sort()).toEqual(
      [join(cross, 'CertiNova_2.1.0_amd64.deb'), join(release, 'CertiNova_2.1.0_amd64.deb')].sort(),
    )
  })
})
