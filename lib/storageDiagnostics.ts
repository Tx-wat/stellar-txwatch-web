import { STORAGE_KEYS } from '@/lib/storageKeys'
import { getStorage } from '@/lib/storage'

/**
 * Keys a human can destructively clear from the diagnostics panel without
 * going through a dedicated flow elsewhere. Contracts are excluded: deleting
 * them here would bypass deleteContract's alert-cascade and the undo toast
 * on /contracts, so that key must stay routed through the existing flows.
 * The storage schema version is excluded too — clearing it would silently
 * re-run every migration against already-migrated data.
 */
const PROTECTED_KEYS: readonly string[] = [STORAGE_KEYS.CONTRACTS, STORAGE_KEYS.STORAGE_VERSION]

export interface StorageKeyDiagnostic {
  key: string
  label: string
  bytes: number
  /** Number of entries: array length when the value parses as a JSON array, 1 for any other non-null value, 0 if absent. */
  entryCount: number
  /** False for keys that must be cleared through their own dedicated flow instead of this panel. */
  clearable: boolean
}

const KEY_LABELS: Record<string, string> = {
  [STORAGE_KEYS.CONTRACTS]: 'Contracts',
  [STORAGE_KEYS.ALERTS]: 'Alert history',
  [STORAGE_KEYS.SETTINGS]: 'Settings',
  [STORAGE_KEYS.STORAGE_VERSION]: 'Storage schema version',
  [STORAGE_KEYS.API_KEY]: 'API key',
  [STORAGE_KEYS.API_KEY_STORAGE_MODE]: 'API key storage mode',
  [STORAGE_KEYS.STREAM_TOKEN]: 'Stream token',
  [STORAGE_KEYS.STREAM_TOKEN_STORAGE_MODE]: 'Stream token storage mode',
  [STORAGE_KEYS.RULE_TEMPLATES]: 'Rule templates',
  [STORAGE_KEYS.TIMEZONE_MODE]: 'Timezone display preference',
  [STORAGE_KEYS.FREIGHTER_PUBLIC_KEY]: 'Connected wallet',
  [STORAGE_KEYS.LAST_CREATED_CONTRACT]: 'Last created contract (session)',
  [STORAGE_KEYS.NEW_CONTRACT_DRAFT]: 'Unsaved add-contract draft (session)',
  [STORAGE_KEYS.ONBOARDING_COMPLETED]: 'Onboarding tour completion flag',
  [STORAGE_KEYS.RECENTLY_VIEWED]: 'Recently viewed contracts',
  [STORAGE_KEYS.ENDPOINT_HEALTH]: 'RPC endpoint health log',
  [STORAGE_KEYS.STORAGE_BANNER_DISMISSED]: 'Dismissed storage-quota banner',
}

function entryCountOf(raw: string | null): number {
  if (raw === null) return 0
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.length : 1
  } catch {
    return 1
  }
}

/** Per-key byte/entry breakdown of every known storage key, largest first. */
export function getStorageKeyDiagnostics(): StorageKeyDiagnostic[] {
  const storage = getStorage()
  const keys = Object.values(STORAGE_KEYS)
  const rows = keys.map((key) => {
    const raw = storage?.getItem(key) ?? null
    const bytes = raw === null ? 0 : (raw.length + key.length) * 2
    return {
      key,
      label: KEY_LABELS[key] ?? key,
      bytes,
      entryCount: entryCountOf(raw),
      clearable: !PROTECTED_KEYS.includes(key),
    }
  })
  return rows.sort((a, b) => b.bytes - a.bytes)
}

/** Raw JSON string for a key, or null if unset — for the per-key export action. */
export function exportStorageKeyAsJson(key: string): string | null {
  return getStorage()?.getItem(key) ?? null
}

/** Clears a single storage key. Throws if the key is protected (see PROTECTED_KEYS). */
export function clearStorageKey(key: string): void {
  if (PROTECTED_KEYS.includes(key)) {
    throw new Error(`"${KEY_LABELS[key] ?? key}" must be cleared through its own flow, not storage diagnostics.`)
  }
  getStorage()?.removeItem(key)
}
