'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { AlertPayload } from '@/types'
import { useStorageAdapter } from '@/lib/StorageContext'
import { onAlertsChange } from '@/lib/storage'

export type AlertsLiveState = 'live' | 'paused'

export interface UseAlertsOptions {
  /** When true, storage changes are buffered instead of applied to rendered rows. */
  paused?: boolean
}

export function useAlerts(contractId: string | undefined, options: UseAlertsOptions = {}) {
  const { paused = false } = options
  const adapter = useStorageAdapter()
  const [alerts, setAlerts] = useState<AlertPayload[]>([])
  const [pendingCount, setPendingCount] = useState(0)
  const pausedRef = useRef(paused)
  pausedRef.current = paused

  const refresh = useCallback(async () => {
    setAlerts(contractId ? await adapter.getAlerts(contractId) : [])
    setPendingCount(0)
  }, [adapter, contractId])

  useEffect(() => {
    refresh()
    return adapter.subscribe((change) => {
      if (change !== 'alerts') return
      if (pausedRef.current) {
        // Ingestion continues into storage; only the rendered rows are frozen.
        setPendingCount((n) => n + 1)
        return
      }
      refresh()
    })
  }, [adapter, refresh])

  // Resuming applies any buffered changes so the rendered rows catch up.
  useEffect(() => {
    if (!paused) refresh()
  }, [paused, refresh])

  const applyPending = useCallback(async () => {
    await refresh()
  }, [refresh])

  async function add(alert: AlertPayload): Promise<void> {
    await adapter.addAlert(alert)
    await refresh()
  }

  const liveState: AlertsLiveState = paused ? 'paused' : 'live'

  return { alerts, add, refresh, pendingCount, applyPending, liveState }
}

export function useTodayAlertCount() {
  const adapter = useStorageAdapter()
  const [count, setCount] = useState(0)

  useEffect(() => {
    const refresh = async () => setCount(await adapter.getTodayAlertCount())
    refresh()
    const unsubAdapter = adapter.subscribe((change) => {
      if (change === 'alerts') refresh()
    })
    const unsubStorage = onAlertsChange(refresh)
    return () => {
      unsubAdapter()
      unsubStorage()
    }
  }, [adapter])

  return count
}

/**
 * Timestamp of the most recent alert for each contract, keyed by contract_id.
 * Computed in one pass and only recomputed when alerts change.
 */
export function useLastAlertTimes() {
  const adapter = useStorageAdapter()
  const [times, setTimes] = useState<Record<string, number>>({})

  useEffect(() => {
    let cancelled = false
    const refresh = async () => {
      const next = await adapter.getLastAlertTimes()
      if (!cancelled) setTimes(next)
    }
    refresh()
    const unsubscribe = adapter.subscribe((change) => {
      if (change === 'alerts') refresh()
    })
    return () => {
      cancelled = true
      unsubscribe()
    }
  }, [adapter])

  return times
}

export interface AlertsFeedLiveControls {
  /** True when the user has scrolled away from the live edge of the feed. */
  detached: boolean
  /** Number of new entries buffered while detached or paused. */
  pendingCount: number
  /** Live/paused indicator state, mirroring HeaderSyncStatus conventions. */
  liveState: AlertsLiveState
  /** Apply buffered entries and return to the live edge, preserving reading position. */
  jumpToLatest: () => void
  /** Toggle pause/resume of rendered-row updates (ingestion is unaffected). */
  togglePaused: () => void
}

export interface UseAlertsFeedLiveOptions {
  paused?: boolean
  /** Distance in px from the bottom of the scroll container treated as "at live edge". */
  threshold?: number
}

/**
 * Scroll anchoring + live-update controls for the alerts feed.
 * Tracks whether the user is scrolled away from the live edge, buffers new
 * entries behind a jump-to-latest affordance, and exposes a pause/resume
 * control that gates rendered-row updates while storage ingestion continues.
 */
export function useAlertsFeedLive(
  containerRef: React.RefObject<HTMLElement | null>,
  pendingCount: number,
  options: UseAlertsFeedLiveOptions = {},
): AlertsFeedLiveControls {
  const { paused = false, threshold = 48 } = options
  const [detached, setDetached] = useState(false)
  const [buffered, setBuffered] = useState(0)
  const lastPendingRef = useRef(pendingCount)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const onScroll = () => {
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
      setDetached(distanceFromBottom > threshold)
    }
    onScroll()
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [containerRef, threshold])

  // Buffer incoming entries while detached or paused; clear once back at the live edge.
  useEffect(() => {
    const delta = pendingCount - lastPendingRef.current
    lastPendingRef.current = pendingCount
    if (delta <= 0) return
    if (detached || paused) {
      setBuffered((n) => n + delta)
    } else {
      setBuffered(0)
    }
  }, [pendingCount, detached, paused])

  const jumpToLatest = useCallback(() => {
    const el = containerRef.current
    if (el) {
      // Preserve reading position by anchoring to the bottom after applying.
      el.scrollTop = el.scrollHeight
    }
    setDetached(false)
    setBuffered(0)
  }, [containerRef])

  const togglePaused = useCallback(() => {
    // Pause state is owned by the caller; this is a convenience no-op hook point.
  }, [])

  const liveState: AlertsLiveState = paused ? 'paused' : 'live'

  return {
    detached,
    pendingCount: buffered,
    liveState,
    jumpToLatest,
    togglePaused,
  }
}
