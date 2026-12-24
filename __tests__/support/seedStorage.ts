/**
 * Shared seed/reset helpers for test suites.
 *
 * Suites should seed and clear browser storage through these helpers rather than
 * writing raw keys, so every suite uses the same keys (from lib/storageKeys) and
 * the same reset path. Clock-sensitive suites should call `useFixedClock` so
 * "today" counts and relative timestamps do not depend on the wall clock.
 */
import { afterEach, beforeEach, vi } from 'vitest'
import { STORAGE_KEYS } from '@/lib/storageKeys'

type SeedableKey = 'CONTRACTS' | 'ALERTS' | 'SETTINGS' | 'RECENTLY_VIEWED' | 'CONTRACT_CHANGE_LOG'

/** A fixed, timezone-independent instant used by clock-sensitive fixtures. */
export const FIXED_NOW_MS = Date.UTC(2026, 0, 15, 12, 0, 0)

/** Write JSON values under the named storage keys. Values are serialised, never stored as objects. */
export function seedStorage(seed: Partial<Record<SeedableKey, unknown>>): void {
  for (const [name, value] of Object.entries(seed) as [SeedableKey, unknown][]) {
    globalThis.localStorage?.setItem(STORAGE_KEYS[name], JSON.stringify(value))
  }
}

/** Remove every app-owned key from localStorage and sessionStorage. */
export function resetStorage(): void {
  const keys = Object.values(STORAGE_KEYS)
  for (const key of keys) {
    globalThis.localStorage?.removeItem(key)
    globalThis.sessionStorage?.removeItem(key)
  }
}

/**
 * Pin the clock to `timestamp` for the current suite. Restores real timers after each test.
 * Call from the top level of a describe block.
 */
export function useFixedClock(timestamp: number = FIXED_NOW_MS): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(timestamp)
  })
  afterEach(() => {
    vi.useRealTimers()
  })
}

/** Register storage reset before and after every test in the enclosing describe block. */
export function useStorageReset(): void {
  beforeEach(() => resetStorage())
  afterEach(() => resetStorage())
}
