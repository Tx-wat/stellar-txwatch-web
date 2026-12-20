'use client'

import { useEffect, useState, useCallback } from 'react'
import { AlertPayload } from '@/types'
import { useStorageAdapter } from '@/lib/StorageContext'
import { getAlertCounts, onAlertsChange } from '@/lib/storage'

export function useAlerts(contractId: string | undefined) {
  const adapter = useStorageAdapter()
  const [alerts, setAlerts] = useState<AlertPayload[]>([])

  const refresh = useCallback(async () => {
    setAlerts(contractId ? await adapter.getAlerts(contractId) : [])
  }, [adapter, contractId])

  useEffect(() => {
    refresh()
    return adapter.subscribe((change) => {
      if (change === 'alerts') refresh()
    })
  }, [adapter, refresh])

  async function add(alert: AlertPayload): Promise<void> {
    await adapter.addAlert(alert)
    await refresh()
  }

  return { alerts, add, refresh }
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

/**
 * Total number of alerts recorded per contract, keyed by contract_id (#200).
 * Recomputed when alerts change, in the same tab or another one.
 */
export function useAlertCounts() {
  const [counts, setCounts] = useState<Record<string, number>>({})

  useEffect(() => {
    const refresh = () => setCounts(getAlertCounts())
    refresh()
    return onAlertsChange(refresh)
  }, [])

  return counts
}
