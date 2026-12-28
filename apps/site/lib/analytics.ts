import type { HeadConfig } from 'vitepress'

export const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js'

export interface AnalyticsOptions {
  /** True only for production builds. Dev and preview never get the beacon. */
  build: boolean
}

/**
 * The Cloudflare Web Analytics beacon for public site pages. Empty unless this is a build and
 * a token is set, so local work and forks without a token send nothing.
 */
export function analyticsHead(
  token: string | undefined,
  { build }: AnalyticsOptions,
): HeadConfig[] {
  const value = token?.trim()
  if (!build || !value) return []
  if (!/^[A-Za-z0-9]{16,64}$/.test(value)) {
    throw new Error('CF_WEB_ANALYTICS_TOKEN does not look like a Web Analytics site token')
  }
  return [
    ['script', { defer: '', src: BEACON_SRC, 'data-cf-beacon': JSON.stringify({ token: value }) }],
  ]
}
