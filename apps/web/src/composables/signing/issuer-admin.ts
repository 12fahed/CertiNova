import { ref, shallowRef, type Ref, type ShallowRef } from 'vue'
import {
  DirectoryError,
  ErrorCode,
  type PublishedDesign,
  type TeamDomain,
} from '@certinova/directory-client'
import type { TeamSigning } from './team-signing.ts'

/** Domains and published designs of the open team, for the Signing page. */
export interface IssuerAdmin {
  readonly designs: ShallowRef<readonly PublishedDesign[] | null>
  readonly designsError: Ref<unknown>
  /** Seconds to wait before checking this domain again. */
  readonly retryAfter: Ref<Readonly<Record<string, number>>>
  loadDesigns(): Promise<void>
  removeDesign(hash: string): Promise<void>
  addDomain(domain: string): Promise<void>
  checkDomain(domain: string): Promise<void>
  removeDomain(domain: string): Promise<void>
}

export function createIssuerAdmin(
  signing: Pick<TeamSigning, 'api' | 'domains' | 'setDomains'>,
): IssuerAdmin {
  const designs = shallowRef<readonly PublishedDesign[] | null>(null)
  const designsError = ref<unknown>(null)
  const retryAfter = ref<Readonly<Record<string, number>>>({})

  const api = () => {
    const target = signing.api.value
    if (!target) throw new DirectoryError(0, 'network_error', 'no directory')
    return target
  }

  function putDomain(next: TeamDomain): void {
    const list = signing.domains.value
    const index = list.findIndex((item) => item.domain === next.domain)
    signing.setDomains(
      index === -1 ? [...list, next] : list.map((item, i) => (i === index ? next : item)),
    )
  }

  const admin: IssuerAdmin = {
    designs,
    designsError,
    retryAfter,
    async loadDesigns() {
      designsError.value = null
      try {
        designs.value = await api().designs.list()
      } catch (error) {
        designsError.value = error
      }
    },
    async removeDesign(hash) {
      await api().designs.remove(hash)
      designs.value = (designs.value ?? []).filter((design) => design.hash !== hash)
    },
    async addDomain(domain) {
      putDomain(await api().domains.add(domain.trim()))
    },
    async checkDomain(domain) {
      try {
        putDomain(await api().domains.check(domain))
        retryAfter.value = { ...retryAfter.value, [domain]: 0 }
      } catch (error) {
        if (error instanceof DirectoryError && error.code === ErrorCode.CheckTooSoon) {
          retryAfter.value = { ...retryAfter.value, [domain]: error.retryAfter ?? 30 }
        }
        throw error
      }
    },
    async removeDomain(domain) {
      await api().domains.remove(domain)
      signing.setDomains(signing.domains.value.filter((item) => item.domain !== domain))
    },
  }
  return admin
}
