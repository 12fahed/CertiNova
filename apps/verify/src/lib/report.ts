import { REPORT_REASONS, type ReportReason } from '@certinova/directory-client'

export const REPORT_REASON_LABELS: Readonly<Record<ReportReason, string>> = {
  impersonation: 'Pretends to be another organisation',
  fraudulent_certificates: 'Issues fake certificates',
  compromised_key: 'Its signing key may be in the wrong hands',
  spam: 'Spam or abuse',
  other: 'Something else',
}

export const REPORT_OPTIONS = REPORT_REASONS.map((value) => ({
  value,
  label: REPORT_REASON_LABELS[value],
}))
