import { describe, expect, it } from 'vitest'
import { osFamily } from './os.ts'

const UA = {
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  linux: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
  android:
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  chromeos:
    'Mozilla/5.0 (X11; CrOS x86_64 15000.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
}

describe('osFamily', () => {
  it.each([
    ['windows', UA.windows],
    ['macos', UA.mac],
    ['linux', UA.linux],
    ['android', UA.android],
    ['ios', UA.iphone],
    ['chromeos', UA.chromeos],
    ['other', 'Mozilla/5.0 (PlayStation 5) AppleWebKit/605.1.15'],
    ['other', ''],
  ] as const)('reads %s from the user agent', (family, userAgent) => {
    expect(osFamily({ userAgent })).toBe(family)
  })

  it('takes iPadOS asking for the desktop site as iOS', () => {
    expect(osFamily({ userAgent: UA.mac, maxTouchPoints: 5 })).toBe('ios')
    expect(osFamily({ userAgent: UA.mac, maxTouchPoints: 0 })).toBe('macos')
  })

  it('prefers client hints when the browser gives them', () => {
    expect(osFamily({ userAgent: UA.linux, userAgentData: { platform: 'Chrome OS' } })).toBe(
      'chromeos',
    )
    expect(osFamily({ userAgent: UA.windows, userAgentData: { platform: 'macOS' } })).toBe('macos')
    expect(osFamily({ userAgent: UA.windows, userAgentData: { platform: '' } })).toBe('windows')
    expect(osFamily({ userAgent: UA.windows, userAgentData: { platform: 'Fuchsia' } })).toBe(
      'windows',
    )
  })

  it('falls back to navigator.platform', () => {
    expect(osFamily({ userAgent: 'Custom', platform: 'Win32' })).toBe('windows')
    expect(osFamily({ userAgent: 'Custom', platform: 'MacIntel' })).toBe('macos')
    expect(osFamily({ userAgent: 'Custom', platform: 'Linux x86_64' })).toBe('linux')
  })
})
