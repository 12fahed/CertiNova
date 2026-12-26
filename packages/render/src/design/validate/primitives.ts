import { RenderError, RenderErrorCode } from '../../errors.ts'
import { isHexColor } from '../color.ts'
import { isAssetHash } from '../refs.ts'
import type { ObjectReader } from './reader.ts'

export function readColor(reader: ObjectReader, key: string): string {
  const value = reader.raw(key)
  if (!isHexColor(value)) {
    throw new RenderError(RenderErrorCode.DesignInvalidColor, 'expected #RRGGBB', reader.at(key))
  }
  return value
}

export function readAsset(reader: ObjectReader, key: string): string {
  const value = reader.raw(key)
  if (!isAssetHash(value)) {
    throw new RenderError(
      RenderErrorCode.DesignInvalidAsset,
      'expected a lower-case hex SHA-256 (64 characters)',
      reader.at(key),
    )
  }
  return value
}
