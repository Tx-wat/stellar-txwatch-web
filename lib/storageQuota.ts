import { STORAGE_KEYS } from '@/lib/storageKeys'
import { STORAGE_CRITICAL_RATIO, STORAGE_WARNING_RATIO } from '@/lib/constants'

/**
 * Early-warning bands for local storage quota usage (#829). The banner shows
 * before writes start failing, and a dismissal only holds until usage escalates.
 */

export type QuotaBand = 'ok' | 'warning' | 'critical'

const BAND_RANK: Record<QuotaBand, number> = { ok: 0, warning: 1, critical: 2 }

export function getQuotaBand(usedBytes: number, quotaBytes: number): QuotaBand {
  if (quotaBytes <= 0) return 'ok'
  const ratio = usedBytes / quotaBytes
  if (ratio >= STORAGE_CRITICAL_RATIO) return 'critical'
  if (ratio >= STORAGE_WARNING_RATIO) return 'warning'
  return 'ok'
}

function getStorage(): Storage | undefined {
  if (typeof window === 'undefined') return undefined
  return window.localStorage
}

/** The band the user dismissed, or null. Only 'warning' and 'critical' are stored. */
export function getDismissedBand(): Exclude<QuotaBand, 'ok'> | null {
  const raw = getStorage()?.getItem(STORAGE_KEYS.STORAGE_BANNER_DISMISSED)
  return raw === 'warning' || raw === 'critical' ? raw : null
}

export function dismissQuotaBand(band: Exclude<QuotaBand, 'ok'>): void {
  getStorage()?.setItem(STORAGE_KEYS.STORAGE_BANNER_DISMISSED, band)
}

/**
 * Whether the banner should show for the current band. A dismissal of
 * 'warning' is overridden once usage reaches 'critical'.
 */
export function shouldShowQuotaBanner(band: QuotaBand, dismissed: QuotaBand | null): boolean {
  if (band === 'ok') return false
  if (dismissed === null) return true
  return BAND_RANK[band] > BAND_RANK[dismissed]
}
