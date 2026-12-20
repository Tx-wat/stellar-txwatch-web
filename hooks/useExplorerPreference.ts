'use client'

import { useEffect, useState } from 'react'
import { STORAGE_KEYS } from '@/lib/storageKeys'

export type ExplorerPreference = 'stellar-expert' | 'stellarchain' | 'horizon'

const STORAGE_SUFFIX = ':explorer'
const STORAGE_KEY = `${STORAGE_KEYS.SETTINGS}${STORAGE_SUFFIX}`
const DEFAULT_EXPLORER: ExplorerPreference = 'stellar-expert'

/** Custom event dispatched in the same tab when the preference changes. */
export const EXPLORER_PREFERENCE_EVENT = 'explorer-preference-change'

function isExplorerPreference(value: unknown): value is ExplorerPreference {
  return value === 'stellar-expert' || value === 'stellarchain' || value === 'horizon'
}

function readStoredPreference(): ExplorerPreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (isExplorerPreference(stored)) return stored
  } catch {
    // Storage may be unavailable; the default is still valid.
  }
  return DEFAULT_EXPLORER
}

/**
 * Notify same-tab subscribers that the explorer preference changed.
 * Call this after writing the preference to storage.
 */
export function notifyExplorerPreferenceChange(preference?: ExplorerPreference): void {
  if (typeof window === 'undefined') return
  try {
    window.dispatchEvent(
      new CustomEvent(EXPLORER_PREFERENCE_EVENT, { detail: preference ?? readStoredPreference() }),
    )
  } catch {
    // CustomEvent may be unavailable in some environments; storage listeners still apply.
  }
}

/** The user's preferred block explorer, defaulting to Stellar Expert. */
export function useExplorerPreference(): ExplorerPreference {
  const [explorer, setExplorer] = useState<ExplorerPreference>(DEFAULT_EXPLORER)

  useEffect(() => {
    const sync = () => setExplorer(readStoredPreference())

    sync()

    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === STORAGE_KEY) sync()
    }

    const onCustom = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail
      if (isExplorerPreference(detail)) {
        setExplorer(detail)
      } else {
        sync()
      }
    }

    window.addEventListener('storage', onStorage)
    window.addEventListener(EXPLORER_PREFERENCE_EVENT, onCustom)

    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(EXPLORER_PREFERENCE_EVENT, onCustom)
    }
  }, [])

  return explorer
}