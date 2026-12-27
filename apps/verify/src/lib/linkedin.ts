import { fromEpochDays } from '@certinova/record'

export interface LinkedInCertification {
  /** The certificate's name: the record's project title. */
  readonly name: string
  readonly organisation: string
  /** Day numbers, as in the record. */
  readonly issuedOn: number
  readonly expiresOn?: number | undefined
  /** The full verify link, fragment included. */
  readonly url: string
  readonly certificateId: string
}

/** LinkedIn's "Add licence or certification" link, filled in. Months are 1 to 12, in UTC. */
export function linkedInAddUrl(cert: LinkedInCertification): string {
  const issued = fromEpochDays(cert.issuedOn)
  const params = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name: cert.name,
    organizationName: cert.organisation,
    issueYear: String(issued.getUTCFullYear()),
    issueMonth: String(issued.getUTCMonth() + 1),
  })
  if (cert.expiresOn !== undefined) {
    const expires = fromEpochDays(cert.expiresOn)
    params.set('expirationYear', String(expires.getUTCFullYear()))
    params.set('expirationMonth', String(expires.getUTCMonth() + 1))
  }
  params.set('certUrl', cert.url)
  params.set('certId', cert.certificateId)
  return `https://www.linkedin.com/profile/add?${params}`
}
