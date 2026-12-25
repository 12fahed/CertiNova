export const RECORD_VERSION = 1

export function isSupportedRecordVersion(version: unknown): version is typeof RECORD_VERSION {
  return version === RECORD_VERSION
}
