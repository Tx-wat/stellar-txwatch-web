'use client'

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { AlertPayload } from '@/types'
import { useStorageAdapter } from '@/lib/StorageContext'
import { StorageAdapter } from '@/lib/storageAdapter'

function subscribeToAlerts(adapter: StorageAdapter, callback: () => void): () => void {
  return adapter.subscribe((change) => {
    if (change === 'alerts') callback()
  })
}

export function useAlerts(contractId: string | undefined) {
  const adapter = useStorageAdapter()
  const subscribe = useCallback((cb: () => void) => subscribeToAlerts(adapter, cb), [adapter])
  const getSnapshot = useCallback(() => adapter.getAllAlertsSnapshot(), [adapter])
  const allAlerts = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const alerts = useMemo(
    () => (contractId ? allAlerts.filter((a) => a.contract_id === contractId) : []),
    [allAlerts, contractId]
  )

  const add = useCallback(
    async (alert: AlertPayload): Promise<void> => {
      await adapter.addAlert(alert)
    },
    [adapter]
  )

  // No-op: alerts are always current via useSyncExternalStore. Kept so
  // existing callers that invoke refresh() after a mutation keep working.
  const refresh = useCallback(async () => {}, [])

  return { alerts, add, refresh }
}

export function useTodayAlertCount() {
  const adapter = useStorageAdapter()
  const subscribe = useCallback((cb: () => void) => subscribeToAlerts(adapter, cb), [adapter])
  const getSnapshot = useCallback(() => adapter.getAllAlertsSnapshot(), [adapter])
  const allAlerts = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  return useMemo(() => {
    const start = new Date().setHours(0, 0, 0, 0)
    return allAlerts.filter((a) => a.timestamp >= start).length
  }, [allAlerts])
}

/**
 * Timestamp of the most recent alert for each contract, keyed by contract_id.
 * Computed in one pass and only recomputed when alerts change.
 */
export function useLastAlertTimes() {
  const adapter = useStorageAdapter()
  const subscribe = useCallback((cb: () => void) => subscribeToAlerts(adapter, cb), [adapter])
  const getSnapshot = useCallback(() => adapter.getAllAlertsSnapshot(), [adapter])
  const allAlerts = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  return useMemo(() => {
    const times: Record<string, number> = {}
    for (const alert of allAlerts) {
      const current = times[alert.contract_id]
      if (current === undefined || alert.timestamp > current) {
        times[alert.contract_id] = alert.timestamp
      }
    }
    return times
  }, [allAlerts])
}
