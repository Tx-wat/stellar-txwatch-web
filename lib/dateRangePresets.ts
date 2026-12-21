/** Quick date-range presets for the global alerts feed (#735). */
export type AlertDateRangePreset = '24h' | '7d' | '30d' | 'all' | 'custom'

export const ALERT_DATE_RANGE_PRESETS: { key: AlertDateRangePreset; label: string }[] = [
  { key: '24h', label: 'Last 24h' },
  { key: '7d', label: 'Last 7d' },
  { key: '30d', label: 'Last 30d' },
  { key: 'all', label: 'All time' },
  { key: 'custom', label: 'Custom range' },
]

const PRESET_MS: Record<'24h' | '7d' | '30d', number> = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
}

export interface AlertDateRangeBounds {
  from?: number
  to?: number
}

/**
 * Resolves a preset (or custom `YYYY-MM-DD` from/to strings) into millisecond
 * timestamp bounds. Custom bounds are inclusive of the full `to` day.
 */
export function resolveAlertDateRangeBounds(
  preset: AlertDateRangePreset,
  customFrom: string,
  customTo: string,
  now: number = Date.now(),
): AlertDateRangeBounds {
  if (preset === 'all') return {}

  if (preset === 'custom') {
    const fromMs = customFrom ? Date.parse(`${customFrom}T00:00:00.000Z`) : NaN
    const toMs = customTo ? Date.parse(`${customTo}T23:59:59.999Z`) : NaN
    return {
      from: Number.isFinite(fromMs) ? fromMs : undefined,
      to: Number.isFinite(toMs) ? toMs : undefined,
    }
  }

  return { from: now - PRESET_MS[preset] }
}

/** `YYYY-MM-DD` for the given ms timestamp, for use in CSV filenames / date inputs. */
export function toIsoDateString(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}
