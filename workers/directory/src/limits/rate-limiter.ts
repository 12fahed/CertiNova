/** True when the request may go ahead. */
export interface RateLimiter {
  allow(key: string): Promise<boolean>
}

/** Workers rate-limit binding. Without the binding every request is allowed. */
export class BindingRateLimiter implements RateLimiter {
  constructor(private readonly binding: RateLimit | undefined) {}

  async allow(key: string): Promise<boolean> {
    if (!this.binding) return true
    const { success } = await this.binding.limit({ key })
    return success
  }
}

export const unlimited: RateLimiter = { allow: async () => true }

export interface RateLimiters {
  /** Per hashed IP, on public reads. */
  readonly publicReads: RateLimiter
  /** Per user, on authenticated writes. */
  readonly writes: RateLimiter
  /** Per hashed IP, on reports. */
  readonly reports: RateLimiter
  /** Per hashed IP, on usage events. */
  readonly eventsByIp: RateLimiter
  /** Per install ID, on usage events. */
  readonly eventsByInstall: RateLimiter
}
