'use client'

import { useEffect, useState, useCallback } from 'react'
import { AlertPayload } from '@/types'
import { useStorageAdapter } from '@/lib/StorageContext'
import { onAlertsChange } from '@/lib/storage'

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
 * All stored alerts across every contract. Used by range-scoped dashboard
 * selectors (lib/alertSelectors.ts) which filter/aggregate client-side.
 */
export function useAllAlerts() {
  const adapter = useStorageAdapter()
  const [alerts, setAlerts] = useState<AlertPayload[]>([])

  useEffect(() => {
    let cancelled = false
    const refresh = async () => {
      const next = await adapter.getAllAlerts()
      if (!cancelled) setAlerts(next)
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

  return alerts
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
