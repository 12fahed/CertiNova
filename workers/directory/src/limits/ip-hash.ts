import { toHex, sha256 } from '../encoding.ts'
import type { SaltStore } from '../stores/types.ts'
import { toDay } from '../time.ts'

/** Hashes IPs with a random salt that changes every UTC day. Raw IPs are never stored. */
export interface IpHasher {
  hash(ip: string, now: number): Promise<string>
}

// Cached per isolate so most requests skip the database.
let cached: { day: number; salt: string } | null = null

export class DailySaltIpHasher implements IpHasher {
  constructor(
    private readonly salts: SaltStore,
    private readonly random: (length: number) => Uint8Array,
  ) {}

  async hash(ip: string, now: number): Promise<string> {
    const day = toDay(now)
    if (cached?.day !== day) {
      cached = { day, salt: await this.salts.forDay(day, toHex(this.random(32))) }
    }
    return toHex((await sha256(`${cached.salt}:${ip}`)).subarray(0, 16))
  }
}

export function resetIpSaltCache(): void {
  cached = null
}
