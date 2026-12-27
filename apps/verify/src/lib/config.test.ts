import { describe, expect, it } from 'vitest'
import { base64UrlEncode } from '@certinova/record'
import { directorySigner, otherDirectory } from '@/test/fixtures.ts'
import { configFrom } from './config.ts'

const key = base64UrlEncode(directorySigner.publicKey)

describe('configFrom', () => {
  it('reads the directory URL and the pinned key', () => {
    const config = configFrom({
      VITE_DIRECTORY_URL: ' http://localhost:8787 ',
      VITE_DIRECTORY_KEY: key,
    })
    expect(config.directoryUrl).toBe('http://localhost:8787')
    expect(config.directoryKeys).toEqual([directorySigner.publicKey])
  })

  it('pins several keys for a rotation', () => {
    const both = `${key}, ${base64UrlEncode(otherDirectory.publicKey)}`
    expect(configFrom({ VITE_DIRECTORY_KEY: both }).directoryKeys).toHaveLength(2)
  })

  it('ignores missing or malformed values', () => {
    expect(configFrom({})).toEqual({ directoryUrl: null, directoryKeys: [] })
    expect(
      configFrom({ VITE_DIRECTORY_URL: 'ftp://x', VITE_DIRECTORY_KEY: 'x'.repeat(10) }),
    ).toEqual({
      directoryUrl: null,
      directoryKeys: [],
    })
    expect(configFrom({ VITE_DIRECTORY_URL: 'not a url' }).directoryUrl).toBeNull()
    expect(configFrom({ VITE_DIRECTORY_KEY: 'A'.repeat(43) + '=' }).directoryKeys).toEqual([])
  })
})
