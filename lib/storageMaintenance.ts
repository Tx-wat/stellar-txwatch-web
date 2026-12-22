'use client'

import { STORAGE_KEYS } from '@/lib/storageKeys'
import { cleanupSnoozes, clearExpiredSnoozes } from '@/lib/snoozeStore'
import {
  migrateToV2,
  migrateToV3,
  migrateToV4,
  migrateContractsEnabled,
  getStorageUsage,
  getEffectiveRetention,
  notify,
} from '@/lib/storage'

export type MaintenanceStepName = 'migrate' | 'prune' | 'reconcile' | 'purge_orphans'

export interface MaintenanceStepResult {
  step: MaintenanceStepName
  mutations: number
  details: Record<string, number>
}

export interface MaintenanceReport {
  ranAt: number
  steps: MaintenanceStepResult[]
  totalMutations: number
  storageBeforeBytes: number
  storageAfterBytes: number
}

function getStorage(): Storage | undefined {
  if (typeof window !== 'undefined') return window.localStorage
  return (globalThis as unknown as { localStorage?: Storage }).localStorage
}

function readJsonArray(key: string): unknown[] {
  const storage = getStorage()
  if (!storage) return []
  try {
    const raw = storage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeJsonArray(key: string, value: unknown[]): void {
  const storage = getStorage()
  if (!storage) return
  storage.setItem(key, JSON.stringify(value))
}

function getId(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null
  const id = (value as { id?: unknown }).id
  return typeof id === 'string' && id.length > 0 ? id : null
}

function getContractId(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null
  const cid = (value as { contract_id?: unknown }).contract_id
  return typeof cid === 'string' && cid.length > 0 ? cid : null
}

function getTimestamp(value: unknown): number {
  if (!value || typeof value !== 'object') return 0
  const ts = (value as { timestamp?: unknown }).timestamp
  return typeof ts === 'number' && Number.isFinite(ts) ? ts : 0
}

export function runMaintenance(now = Date.now()): MaintenanceReport {
  const storageBeforeBytes = getStorageUsage().usedBytes
  const steps: MaintenanceStepResult[] = []

  // 1) migrate
  const beforeVersion = getStorage()?.getItem(STORAGE_KEYS.STORAGE_VERSION) ?? null
  migrateToV2()
  migrateToV3()
  migrateToV4()
  migrateContractsEnabled()
  const afterVersion = getStorage()?.getItem(STORAGE_KEYS.STORAGE_VERSION) ?? null
  const migrationMutations = beforeVersion === afterVersion ? 0 : 1
  steps.push({
    step: 'migrate',
    mutations: migrationMutations,
    details: { versionChanged: migrationMutations },
  })

  // 2) prune by age/caps — bounds come from user settings (#750) when set,
  // falling back to the compile-time defaults in lib/constants.ts.
  const { retentionDays, perContractCap } = getEffectiveRetention()
  const alerts = readJsonArray(STORAGE_KEYS.ALERTS)
  const cutoff = now - retentionDays * 24 * 60 * 60 * 1000
  const byAge = alerts.filter((a) => getTimestamp(a) >= cutoff)
  const prunedByAge = alerts.length - byAge.length

  const sorted = [...byAge].sort((a, b) => getTimestamp(b) - getTimestamp(a))
  const counts: Record<string, number> = {}
  const capped: unknown[] = []
  let prunedByCap = 0
  for (const a of sorted) {
    const cid = getContractId(a) ?? '__unknown__'
    counts[cid] = (counts[cid] ?? 0) + 1
    if (counts[cid] <= perContractCap) capped.push(a)
    else prunedByCap++
  }
  // keep deterministic order (newest first) for stored alerts
  if (prunedByAge > 0 || prunedByCap > 0) {
    writeJsonArray(STORAGE_KEYS.ALERTS, capped)
  }
  steps.push({
    step: 'prune',
    mutations: prunedByAge + prunedByCap,
    details: { expiredAlerts: prunedByAge, cappedAlerts: prunedByCap },
  })

  // 3) reconcile identities (dedupe by id, keep newest/last valid)
  const contracts = readJsonArray(STORAGE_KEYS.CONTRACTS)
  const seenContracts = new Set<string>()
  const dedupedContracts: unknown[] = []
  let duplicateContracts = 0
  for (const c of contracts) {
    const id = getId(c)
    if (!id) { dedupedContracts.push(c); continue }
    if (seenContracts.has(id)) { duplicateContracts++; continue }
    seenContracts.add(id)
    dedupedContracts.push(c)
  }
  if (duplicateContracts > 0) writeJsonArray(STORAGE_KEYS.CONTRACTS, dedupedContracts)

  const alertsAfterPrune = readJsonArray(STORAGE_KEYS.ALERTS)
  const seenAlerts = new Set<string>()
  const dedupedAlerts: unknown[] = []
  let duplicateAlerts = 0
  for (const a of alertsAfterPrune) {
    const id = getId(a)
    if (!id) { dedupedAlerts.push(a); continue }
    if (seenAlerts.has(id)) { duplicateAlerts++; continue }
    seenAlerts.add(id)
    dedupedAlerts.push(a)
  }
  if (duplicateAlerts > 0) writeJsonArray(STORAGE_KEYS.ALERTS, dedupedAlerts)
  steps.push({
    step: 'reconcile',
    mutations: duplicateContracts + duplicateAlerts,
    details: { duplicateContracts, duplicateAlerts },
  })

  // 4) purge orphans
  const contractRecords = readJsonArray(STORAGE_KEYS.CONTRACTS)
  const validContractIds = new Set(
    contractRecords
      .map(getContractId)
      .filter((v): v is string => !!v),
  )
  // Keep alerts whose contract_id matches a known watched contract.
  // If there are no contracts at all, skip orphan-alert deletion to avoid data loss on a transient empty state.
  const currentAlerts = readJsonArray(STORAGE_KEYS.ALERTS)
  let orphanAlerts = 0
  if (validContractIds.size > 0) {
    const keptAlerts = currentAlerts.filter((a) => {
      const cid = getContractId(a)
      if (!cid) return true
      return validContractIds.has(cid)
    })
    orphanAlerts = currentAlerts.length - keptAlerts.length
    if (orphanAlerts > 0) writeJsonArray(STORAGE_KEYS.ALERTS, keptAlerts)
  }

  // Expired/orphaned snoozes. When no contracts exist, only expire (don't orphan-purge by contract id).
  let expiredSnoozes = 0
  let orphanedSnoozes = 0
  if (validContractIds.size > 0) {
    const snoozeCleanup = cleanupSnoozes(validContractIds, now)
    expiredSnoozes = snoozeCleanup.expired
    orphanedSnoozes = snoozeCleanup.orphaned
  } else {
    expiredSnoozes = clearExpiredSnoozes(now)
    orphanedSnoozes = 0
  }

  steps.push({
    step: 'purge_orphans',
    mutations: orphanAlerts + expiredSnoozes + orphanedSnoozes,
    details: {
      orphanAlerts,
      expiredSnoozes,
      orphanedSnoozes,
    },
  })

  const totalMutations = steps.reduce((sum, s) => sum + s.mutations, 0)
  // This pass writes to storage directly (not through save()/addAlert/etc.),
  // so useSyncExternalStore-backed hooks (#747) need an explicit nudge to
  // pick up anything a migration, prune, or orphan-purge step changed.
  if (totalMutations > 0) {
    notify(STORAGE_KEYS.CONTRACTS)
    notify(STORAGE_KEYS.ALERTS)
  }
  return {
    ranAt: now,
    steps,
    totalMutations,
    storageBeforeBytes,
    storageAfterBytes: getStorageUsage().usedBytes,
  }
}
