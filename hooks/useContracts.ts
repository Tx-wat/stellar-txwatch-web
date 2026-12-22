'use client'

import { useCallback, useState, useSyncExternalStore } from 'react'
import { WatchedContract } from '@/types'
import { getContracts, saveContract, deleteContract } from '@/lib/storage'
import { checkContractExists } from '@/lib/stellar'
import { useStorageAdapter } from '@/lib/useStorageAdapter'
import {
  isApiConfigured,
  fetchContractsFromApi,
  saveContractToApi,
  deleteContractFromApi,
} from '@/lib/api'

const BATCH_SIZE = 10
const BATCH_DELAY_MS = 300

function isTestnetNetwork(network: string | undefined): boolean {
  if (!network) return false
  const normalized = network.toLowerCase()
  return normalized === 'testnet' || normalized === 'futurenet'
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export type ExistenceResult = boolean | 'unknown'

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error'

export interface SyncState {
  status: SyncStatus
  /** Unix ms timestamp of the most recent successful sync. Null until first success. */
  lastSyncedAt: number | null
}

export async function checkContractsExistence(
  contracts: WatchedContract[]
): Promise<Map<string, ExistenceResult>> {
  const results = new Map<string, ExistenceResult>()
  const targets = contracts.filter((c) => isTestnetNetwork(c.network))

  for (let i = 0; i < targets.length; i += BATCH_SIZE) {
    const batch = targets.slice(i, i + BATCH_SIZE)
    await Promise.all(
      batch.map(async (contract) => {
        try {
          const result = await checkContractExists(contract.contract_id, contract.network)
          results.set(contract.contract_id, result.exists)
        } catch {
          results.set(contract.contract_id, 'unknown')
        }
      })
    )
    if (i + BATCH_SIZE < targets.length) await delay(BATCH_DELAY_MS)
  }

  return results
}

const UNDO_WINDOW_MS = 8000

const EMPTY_CONTRACTS: WatchedContract[] = []

function subscribeToContracts(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  return onContractsChange(callback)
}

function getServerContractsSnapshot(): WatchedContract[] {
  return EMPTY_CONTRACTS
}

/**
 * Reads directly from lib/storage.ts (not useStorageAdapter) so this hook
 * keeps working when rendered outside a StorageProvider, e.g. in tests.
 */
export function useContracts() {
  const contracts = useSyncExternalStore(
    subscribeToContracts,
    getContractsSnapshot,
    getServerContractsSnapshot
  )
  const [missingIds, setMissingIds] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle')
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)

  const syncFromApi = useCallback(async () => {
    if (!isApiConfigured()) return
    setSyncStatus('syncing')
    try {
      const remote = await fetchContractsFromApi()
      for (const contract of remote) saveContract(contract)
      setSyncStatus('synced')
      setLastSyncedAt(Date.now())
    } catch {
      setSyncStatus('error')
      setLastSyncedAt(Date.now())
    }
  }, [refresh])

  useEffect(() => {
    refresh()
  }, [refresh])

  // Other tabs write to localStorage directly; the storage event only fires
  // in tabs that did not perform the write, so this picks up cross-tab edits.
  // (Already handled by the mount effect above; kept as a single listener.)

  async function add(contract: WatchedContract): Promise<void> {
    saveContract(contract)
    if (isApiConfigured()) {
      setSyncStatus('syncing')
      try {
        await saveContractToApi(contract)
        setSyncStatus('synced')
        setLastSyncedAt(Date.now())
      } catch {
        setSyncStatus('error')
      }
    }
  }

  async function remove(id: string): Promise<void> {
    deleteContract(id)
    if (isApiConfigured()) {
      setSyncStatus('syncing')
      try {
        await deleteContractFromApi(id)
        setSyncStatus('synced')
        setLastSyncedAt(Date.now())
      } catch {
        setSyncStatus('error')
      }
    }
  }

  function update(contract: WatchedContract) {
    saveContract(contract)
  }

  function removeMissing() {
    missingIds.forEach((id) => deleteContract(id))
    setMissingIds([])
  }

  function refresh() {
    setLoading(false)
  }

  return {
    contracts,
    missingIds,
    loading,
    syncStatus,
    lastSyncedAt,
    add,
    remove,
    update,
    removeMissing,
    refresh,
    syncFromApi,
  }
}

export { UNDO_WINDOW_MS }
