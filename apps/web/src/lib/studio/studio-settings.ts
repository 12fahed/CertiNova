import { watch, type Ref } from 'vue'
import { isHexColor } from '@certinova/render'
import { STUDIO_LENGTH_UNIT, STUDIO_RECENT_COLOURS } from '@/database/settings-keys.ts'
import { LENGTH_UNITS, type LengthUnit } from '@/lib/design/units.ts'

/** The part of the settings repository the studio uses. Global settings, not per workspace. */
export interface SettingsPort {
  get(key: string): Promise<unknown>
  set(key: string, value: string | string[]): Promise<unknown>
}

export const MAX_RECENT_COLOURS = 8

export function parseUnit(value: unknown): LengthUnit | null {
  return LENGTH_UNITS.includes(value as LengthUnit) ? (value as LengthUnit) : null
}

export function parseColours(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((c): c is string => isHexColor(c)).slice(0, MAX_RECENT_COLOURS)
}

/** Puts `colour` first, without duplicates. */
export function pushRecentColour(list: readonly string[], colour: string): string[] {
  const upper = colour.toUpperCase()
  return [upper, ...list.filter((c) => c.toUpperCase() !== upper)].slice(0, MAX_RECENT_COLOURS)
}

/**
 * Loads the saved unit and colours into the refs, then saves every change. A failed read or write
 * keeps the defaults: these are conveniences, not data.
 */
export async function bindStudioSettings(
  settings: SettingsPort,
  unit: Ref<LengthUnit>,
  colours: Ref<string[]>,
): Promise<() => void> {
  try {
    const [savedUnit, savedColours] = await Promise.all([
      settings.get(STUDIO_LENGTH_UNIT),
      settings.get(STUDIO_RECENT_COLOURS),
    ])
    unit.value = parseUnit(savedUnit) ?? unit.value
    colours.value = parseColours(savedColours)
  } catch {
    // Keep the defaults.
  }
  const save = (key: string, value: string | string[]) =>
    void settings.set(key, value).catch(() => {})
  const stopUnit = watch(unit, (value) => save(STUDIO_LENGTH_UNIT, value))
  const stopColours = watch(colours, (value) => save(STUDIO_RECENT_COLOURS, value))
  return () => {
    stopUnit()
    stopColours()
  }
}
