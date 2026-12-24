'use client'

import { useEffect, useRef, useState } from 'react'
import { getContracts, getAlerts, getAllAlerts, onAlertsChange, onContractsChange } from '@/lib/storage'
import { WatchedContract, AlertPayload } from '@/types'

/**
 * Lifecycle state of a data feed. `loading` until the first load settles,
 * then `ready`. `error` when the loader throws.
 */
export type FeedState = 'loading' | 'ready' | 'error'

export interface FeedResult<T> {
  data: T
  state: FeedState
  /** Reload the feed on demand (e.g. after a local write). */
  refresh: () => void
}

/**
 * Generic subscription-backed feed. Runs `load` on mount, reruns it whenever
 * `subscribe` fires, and tears the subscription down on unmount or when
 * `deps` change. Stale results from superseded loads are discarded.
 */
export function useFeedData<T>(
  load: () => T,
  subscribe: (onChange: () => void) => () => void,
  initial: T,
  deps: readonly unknown[] = []
): FeedResult<T> {
  const [data, setData] = useState<T>(initial)
  const [state, setState] = useState<FeedState>('loading')
  const [tick, setTick] = useState(0)
  // Keep the latest loader without re-subscribing on every render.
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    let active = true
    const run = () => {
      try {
        const next = loadRef.current()
        if (!active) return
        setData(next)
        setState('ready')
      } catch {
        if (active) setState('error')
      }
    }
    run()
    const unsubscribe = subscribe(run)
    return () => {
      active = false
      unsubscribe()
    }
    // `tick` forces a reload from refresh(); `deps` are caller-supplied keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribe, tick, ...deps])

  return { data, state, refresh: () => setTick((t) => t + 1) }
}

const NO_CONTRACTS: WatchedContract[] = []
const NO_ALERTS: AlertPayload[] = []

/** All watched contracts, kept in sync with storage. */
export function useContractFeed(): FeedResult<WatchedContract[]> {
  return useFeedData(getContracts, onContractsChange, NO_CONTRACTS)
}

/**
 * Alerts for one contract (by internal id or contract address), or an empty
 * list when no id is given. Re-keyed when the id changes.
 */
export function useAlertFeed(contractId: string | undefined): FeedResult<AlertPayload[]> {
  return useFeedData(
    () => (contractId ? getAlerts(contractId) : []),
    onAlertsChange,
    NO_ALERTS,
    [contractId]
  )
}

/** Every stored alert across contracts, kept in sync with storage. */
export function useAllAlertsFeed(): FeedResult<AlertPayload[]> {
  return useFeedData(getAllAlerts, onAlertsChange, NO_ALERTS)
}
