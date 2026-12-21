'use client'

import { useSyncExternalStore } from 'react'
import { getConnectivitySnapshot, subscribeConnectivity } from '@/lib/connectivity'

/** True while the app believes it is offline. Server render assumes online. */
export function useIsOffline(): boolean {
  return useSyncExternalStore(subscribeConnectivity, getConnectivitySnapshot, () => false)
}
