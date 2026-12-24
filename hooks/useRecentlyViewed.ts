'use client'

import { useCallback, useEffect, useState } from 'react'
import { STORAGE_KEYS } from '@/lib/storageKeys'

const KEY = STORAGE_KEYS.RECENTLY_VIEWED
const MAX_ITEMS = 5
const MAX_PINS = 5

interface StoredState {
  ids: string[]
  pinned: string[]
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string')
}

function readState(): StoredState {
  if (typeof window === 'undefined') return { ids: [], pinned: [] }
  try {
    // eslint-disable-next-line no-restricted-properties -- TODO(ADR-0001): route recent-viewed persistence through storage helper
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return { ids: [], pinned: [] }
    const parsed: unknown = JSON.parse(raw)
    // Legacy format: a bare array of ids. Preserve it unchanged, with no pins.
    if (isStringArray(parsed)) return { ids: parsed, pinned: [] }
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>
      return {
        ids: isStringArray(record.ids) ? record.ids : [],
        pinned: isStringArray(record.pinned) ? record.pinned : [],
      }
    }
    return { ids: [], pinned: [] }
  } catch {
    return { ids: [], pinned: [] }
  }
}

function writeState(state: StoredState): void {
  if (typeof window === 'undefined') return
  try {
    // Keep the legacy bare-array shape when nothing is pinned so unmanaged
    // readers of the key continue to see the same payload.
    const payload = state.pinned.length > 0 ? { ids: state.ids, pinned: state.pinned } : state.ids
    // eslint-disable-next-line no-restricted-properties -- TODO(ADR-0001): route recent-viewed persistence through storage helper
    window.localStorage.setItem(KEY, JSON.stringify(payload))
  } catch {
    // quota exceeded — skip silently
  }
}

function applyView(state: StoredState, id: string): StoredState {
  const pinned = state.pinned.includes(id) ? state.pinned : state.pinned
  const without = state.ids.filter((existing) => existing !== id)
  const nextIds = [id, ...without]
  // Pinned entries survive the recency window; only unpinned entries are trimmed.
  const pinnedSet = new Set(pinned)
  const unpinned = nextIds.filter((existing) => !pinnedSet.has(existing))
  const keptUnpinned = unpinned.slice(0, MAX_ITEMS)
  const keptSet = new Set(keptUnpinned)
  const ids = nextIds.filter((existing) => pinnedSet.has(existing) || keptSet.has(existing))
  return { ids, pinned }
}

/**
 * Tracks the last `MAX_ITEMS` distinct contract IDs that have been viewed,
 * plus a bounded list of pinned IDs that survive displacement.
 *
 * Usage:
 *   const { recentIds, pinnedIds, recordView, removeFromRecent, pin, unpin, clearAll } = useRecentlyViewed()
 *
 * Call `recordView(id)` whenever a contract detail page mounts.
 * Read `recentIds` / `pinnedIds` on the contracts list page to render the
 * "Recently Viewed" section (pinned entries grouped above recents).
 */
export function useRecentlyViewed() {
  const [recentIds, setRecentIds] = useState<string[]>([])
  const [pinnedIds, setPinnedIds] = useState<string[]>([])

  useEffect(() => {
    const state = readState()
    setRecentIds(state.ids)
    setPinnedIds(state.pinned)
  }, [])

  const recordView = useCallback((id: string) => {
    setRecentIds((prevIds) => {
      setPinnedIds((prevPinned) => {
        const next = applyView({ ids: prevIds, pinned: prevPinned }, id)
        writeState(next)
        return next.pinned
      })
      const state = readState()
      return state.ids.length > 0 ? state.ids : prevIds
    })
  }, [])

  const removeFromRecent = useCallback((id: string) => {
    setRecentIds((prev) => {
      const next = prev.filter((existing) => existing !== id)
      writeState({ ids: next, pinned: readState().pinned })
      return next
    })
  }, [])

  const pin = useCallback((id: string) => {
    setPinnedIds((prevPinned) => {
      if (prevPinned.includes(id)) return prevPinned
      const nextPinned = [id, ...prevPinned].slice(0, MAX_PINS)
      const state = readState()
      writeState({ ids: state.ids, pinned: nextPinned })
      return nextPinned
    })
  }, [])

  const unpin = useCallback((id: string) => {
    setPinnedIds((prevPinned) => {
      const nextPinned = prevPinned.filter((existing) => existing !== id)
      const state = readState()
      writeState({ ids: state.ids, pinned: nextPinned })
      return nextPinned
    })
  }, [])

  const clearAll = useCallback(() => {
    // Clear-all removes recents only; pinned entries are retained.
    setRecentIds((prev) => {
      const pinned = readState().pinned
      const next = prev.filter((existing) => pinned.includes(existing))
      writeState({ ids: next, pinned })
      return next
    })
  }, [])

  return { recentIds, pinnedIds, recordView, removeFromRecent, pin, unpin, clearAll }
}
