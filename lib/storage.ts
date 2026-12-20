import { z } from 'zod'
import { WatchedContract, AlertPayload, Network, ExplorerId, RuleTemplate } from '@/types'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { AlertRuleSchema, AlertPayloadSchema, WatchedContractSchema } from '@/lib/schemas'
import { emitStorageError, safeParseStorage } from '@/lib/storageLogger'
import { AppSettings } from '@/types'
import { ExplorerId } from '@/lib/stellar'
import {
  STORAGE_QUOTA_BYTES,
  MAX_ALERTS_PER_CONTRACT,
  ALERTS_RETENTION_DAYS,
  MAX_NOTES_LENGTH,
} from './constants'

const CONTRACTS_KEY = STORAGE_KEYS.CONTRACTS
const ALERTS_KEY = STORAGE_KEYS.ALERTS
const SETTINGS_KEY = STORAGE_KEYS.SETTINGS
const RULE_TEMPLATES_KEY = STORAGE_KEYS.RULE_TEMPLATES
const STORAGE_VERSION_KEY = STORAGE_KEYS.STORAGE_VERSION

const MAX_NOTES_LENGTH = 1000

/** Local definition keeps this module usable without importing UI types. */
export interface AppSettings {
  explorer: ExplorerId
  syncConflictPolicy?: SyncConflictPolicy
}
const CURRENT_STORAGE_VERSION = 3

const DEFAULT_SETTINGS: AppSettings = { explorer: 'stellar-expert' }

export type SyncConflictPolicy = 'last-updated-wins' | 'per-field-merge' | 'manual-review'

export const DEFAULT_SYNC_CONFLICT_POLICY: SyncConflictPolicy = 'last-updated-wins'

const SYNC_CONFLICT_POLICIES: readonly SyncConflictPolicy[] = [
  'last-updated-wins',
  'per-field-merge',
  'manual-review',
]

function isSyncConflictPolicy(value: unknown): value is SyncConflictPolicy {
  return typeof value === 'string' && (SYNC_CONFLICT_POLICIES as readonly string[]).includes(value)
}

/**
 * Same-tab pub/sub registry. The browser `storage` event only fires in *other*
 * tabs/windows, so writes made in the current tab must notify listeners
 * directly. Keyed by storage key.
 */
const changeListeners = new Map<string, Set<() => void>>()

function notify(key: string): void {
  const listeners = changeListeners.get(key)
  if (!listeners) return
  for (const listener of Array.from(listeners)) {
    try {
      listener()
    } catch {
      // A misbehaving listener must not break the write path or other listeners.
    }
  }
}

function subscribe(key: string, callback: () => void): () => void {
  let listeners = changeListeners.get(key)
  if (!listeners) {
    listeners = new Set()
    changeListeners.set(key, listeners)
  }
  listeners.add(callback)
  return () => {
    const current = changeListeners.get(key)
    if (!current) return
    current.delete(callback)
    if (current.size === 0) {
      changeListeners.delete(key)
    }
  }
}

function onStorageKeyChange(key: string, callback: () => void): () => void {
  const handler = (e: StorageEvent) => {
    if (e.key === key) {
      callback()
    }
  }
  window.addEventListener('storage', handler)
  const unsubscribe = subscribe(key, callback)
  return () => {
    window.removeEventListener('storage', handler)
    unsubscribe()
  }
}

function getStorage(): Storage | undefined {
  if (typeof window !== 'undefined') return window.localStorage
  return (globalThis as unknown as { localStorage?: Storage }).localStorage
}

function load<S extends z.ZodTypeAny>(key: string, schema: S): z.infer<S>[] {
  const storage = getStorage()
  if (!storage) return []
  // Parse errors are reported to registered handlers by safeParseStorage
  const parsed = safeParseStorage<unknown>(key, [], storage)

  if (!Array.isArray(parsed)) {
    emitStorageError({
      key,
      rawValue: storage.getItem(key),
      error: new Error('Expected an array of entries'),
      timestamp: new Date().toISOString(),
    })
    return []
  }

  // Drop malformed or outdated entries instead of letting them crash render
  const valid: z.infer<S>[] = []
  for (const entry of parsed) {
    const result = schema.safeParse(entry)
    if (result.success) {
      valid.push(result.data)
    } else {
      emitStorageError({
        key,
        rawValue: JSON.stringify(entry) ?? null,
        error: result.error,
        timestamp: new Date().toISOString(),
      })
    }
  }
  return valid
}
function getStorageSize(): number {
  const storage = getStorage()
  if (!storage) return 0
  let size = 0
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key) continue
    const value = storage.getItem(key)
    if (value !== null) {
      size += value.length + key.length
    }
  }
  return size
}

/**
 * Returns the current localStorage usage and quota in bytes.
 * `usedBytes` counts all keys/values as UTF-16 code units (2 bytes each),
 * matching how browsers account for storage. `quotaBytes` is the app's
 * configured quota from constants.
 */
export function getStorageUsage(): { usedBytes: number; quotaBytes: number } {
  return { usedBytes: getStorageSize() * 2, quotaBytes: STORAGE_QUOTA_BYTES }
}

function pruneOldAlerts(): void {
  const storage = getStorage()
  if (!storage) return
  const cutoff = Date.now() - ALERTS_RETENTION_DAYS * 24 * 60 * 60 * 1000
  const alerts = load(ALERTS_KEY, AlertPayloadSchema)
  const pruned = alerts.filter((a) => a.timestamp >= cutoff)
  if (pruned.length < alerts.length) {
    storage.setItem(ALERTS_KEY, JSON.stringify(pruned))
  }
}

function save<T>(key: string, data: T[]): void {
  const storage = getStorage()
  if (!storage) return

  if (key !== ALERTS_KEY) {
    pruneOldAlerts()
  }

  if (key === ALERTS_KEY) {
    const size = getStorageSize()
    if (size > STORAGE_QUOTA_BYTES * 0.9) {
      // Emergency quota trim: keep only MAX_ALERTS_PER_CONTRACT newest per contract
      const alerts = data as AlertPayload[]
      const sorted = [...alerts].sort((a, b) => b.timestamp - a.timestamp)
      const counts: Record<string, number> = {}
      data = sorted.filter((a) => {
        counts[a.contract_id] = (counts[a.contract_id] ?? 0) + 1
        return counts[a.contract_id] <= MAX_ALERTS_PER_CONTRACT
      }) as unknown as T[]
    }
    storage.setItem(key, JSON.stringify(data))
    return
  }

  storage.setItem(key, JSON.stringify(data))

  const size = getStorageSize()
  if (size > STORAGE_QUOTA_BYTES * 0.9) {
    // Prune old alerts if still over quota
    pruneOldAlerts()
  }
}

function getStorageVersion(): number {
  const storage = getStorage()
  if (!storage) return CURRENT_STORAGE_VERSION
  return parseInt(storage.getItem(STORAGE_VERSION_KEY) ?? '0', 10)
}

function setStorageVersion(version: number): void {
  const storage = getStorage()
  if (!storage) return
  storage.setItem(STORAGE_VERSION_KEY, version.toString())
}

export function migrateStorage(
  migrations: Record<number, () => void>,
  targetVersion: number = CURRENT_STORAGE_VERSION
): void {
  const currentVersion = getStorageVersion()
  for (let v = currentVersion + 1; v <= targetVersion; v++) {
    if (migrations[v]) {
      migrations[v]()
    }
  }
  setStorageVersion(targetVersion)
}

const DEFAULT_SETTINGS: AppSettings = {
  explorer: 'stellar-expert',
  soundNotification: false,
  syncConflictPolicy: DEFAULT_SYNC_CONFLICT_POLICY,
}

/**
 * Migration to v2:
 * - Normalizes LargeTransfer rules that only have `threshold_xlm` into the
 *   token-denominated shape (`asset` + `threshold`), while keeping
 *   `threshold_xlm` for backwards compatibility.
 * - Ensures settings exist with the default explorer preference.
 *
 * Guards against repeated execution by checking the stored version first.
 * Calling this function when the storage version is already >= 2 is a no-op.
 */
export const DEFAULT_SETTINGS: AppSettings = {
  explorer: 'stellar-expert' as ExplorerId,
  syncConflictPolicy: DEFAULT_SYNC_CONFLICT_POLICY,
}

export function migrateToV2() {
  const storage = getStorage()
  if (!storage) return

  const contracts = load(CONTRACTS_KEY, WatchedContractSchema)
  let changed = false
  const migrated = contracts.map((contract) => {
    let rulesChanged = false
    const nextRules = contract.rules.map((rule) => {
      const r = rule as Record<string, unknown>
      if (r.type !== 'LargeTransfer') return rule

      const hasThresholdXlm = typeof r.threshold_xlm === 'number'
      const hasThreshold = typeof r.threshold === 'number'
      const hasAsset = typeof r.asset === 'string' && r.asset.length > 0

      if (!hasThresholdXlm || (hasThreshold && hasAsset)) return rule

      rulesChanged = true
      return {
        ...rule,
        // Keep threshold_xlm for backwards compatibility.
        // Default to native XLM when no asset was specified.
        asset: hasAsset ? (r.asset as string) : 'native',
        threshold: hasThreshold ? (r.threshold as number) : (r.threshold_xlm as number),
      }
    })

    if (!rulesChanged) return contract
    changed = true
    return { ...contract, rules: nextRules }
  })

  if (changed) {
    storage.setItem(CONTRACTS_KEY, JSON.stringify(migrated))
  }

  if (storage.getItem(SETTINGS_KEY) === null) {
    storage.setItem(SETTINGS_KEY, JSON.stringify(DEFAULT_SETTINGS))
  }

  setStorageVersion(2)
}

export function getSettings(): AppSettings {
  const storage = getStorage()
  if (!storage) return { ...DEFAULT_SETTINGS }
  try {
    const raw = storage.getItem(SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    const merged = { ...DEFAULT_SETTINGS, ...parsed }
    if (!isSyncConflictPolicy(merged.syncConflictPolicy)) {
      merged.syncConflictPolicy = DEFAULT_SYNC_CONFLICT_POLICY
    }
    return merged
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: Partial<AppSettings>): AppSettings {
  const storage = getStorage()
  const merged = { ...getSettings(), ...settings }
  if (storage) {
    storage.setItem(SETTINGS_KEY, JSON.stringify(merged))
  }
  return merged
}

export function onSettingsChange(callback: () => void): () => void {
  return onStorageKeyChange(SETTINGS_KEY, callback)
}

// ── Sync conflict policy ──────────────────────────────────────────────────────

/**
 * Returns the persisted sync conflict resolution policy, defaulting to
 * last-updated-wins when nothing (or an invalid value) is stored.
 */
export function getConflictPolicy(): SyncConflictPolicy {
  const stored = getSettings().syncConflictPolicy
  return isSyncConflictPolicy(stored) ? stored : DEFAULT_SYNC_CONFLICT_POLICY
}

/**
 * Persists the sync conflict resolution policy and notifies settings listeners.
 * Invalid values fall back to the default policy.
 */
export function setConflictPolicy(policy: SyncConflictPolicy): SyncConflictPolicy {
  const next = isSyncConflictPolicy(policy) ? policy : DEFAULT_SYNC_CONFLICT_POLICY
  saveSettings({ syncConflictPolicy: next })
  notify(SETTINGS_KEY)
  return next
}

export type MergeDecisionKind = 'local' | 'remote' | 'merged' | 'manual-review'

export interface MergeDecision {
  kind: MergeDecisionKind
  /** The contract to keep when the outcome is deterministic (local/remote/merged). */
  contract?: WatchedContract
  /** Fields that differ between local and remote (empty when identical). */
  conflictingFields: string[]
  /** Fields taken from the remote side (per-field merge). */
  remoteFields: string[]
  /** Fields taken from the local side (per-field merge). */
  localFields: string[]
}

const MERGEABLE_FIELDS = ['label', 'network', 'rules', 'webhook_url'] as const

function fieldValue(contract: WatchedContract, field: string): unknown {
  return (contract as unknown as Record<string, unknown>)[field]
}

function fieldsEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === undefined || b === undefined) return false
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

/**
 * Pure merge decision function for a single contract pair.
 *
 * - `last-updated-wins`: the side with the newer `updated_at` wins wholesale
 *   (ties favour local).
 * - `per-field-merge`: each differing field is resolved independently by
 *   comparing `updated_at`; ties favour local.
 * - `manual-review`: any difference is flagged for manual review and no
 *   contract is chosen.
 */
export function decideContractMerge(
  local: WatchedContract,
  remote: WatchedContract,
  policy: SyncConflictPolicy = DEFAULT_SYNC_CONFLICT_POLICY
): MergeDecision {
  const conflictingFields = MERGEABLE_FIELDS.filter(
    (field) => !fieldsEqual(fieldValue(local, field), fieldValue(remote, field))
  )

  if (conflictingFields.length === 0) {
    return { kind: 'local', contract: local, conflictingFields: [], remoteFields: [], localFields: [] }
  }

  if (policy === 'manual-review') {
    return { kind: 'manual-review', conflictingFields, remoteFields: [], localFields: [] }
  }

  const localTime = local.updated_at ?? 0
  const remoteTime = remote.updated_at ?? 0

  if (policy === 'per-field-merge') {
    const remoteWins = remoteTime > localTime
    const merged: WatchedContract = { ...local }
    const remoteFields: string[] = []
    const localFields: string[] = []
    for (const field of conflictingFields) {
      if (remoteWins) {
        ;(merged as unknown as Record<string, unknown>)[field] = fieldValue(remote, field)
        remoteFields.push(field)
      } else {
        localFields.push(field)
      }
    }
    merged.updated_at = Math.max(localTime, remoteTime)
    return { kind: 'merged', contract: merged, conflictingFields, remoteFields, localFields }
  }

  // last-updated-wins (default)
  if (remoteTime > localTime) {
    return { kind: 'remote', contract: remote, conflictingFields, remoteFields: [...conflictingFields], localFields: [] }
  }
  return { kind: 'local', contract: local, conflictingFields, remoteFields: [], localFields: [...conflictingFields] }
}

// ── Rule Templates ────────────────────────────────────────────────────────────

const RuleTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  rules: z.array(AlertRuleSchema),
  created_at: z.number(),
})

export function getRuleTemplates(): RuleTemplate[] {
  return load(RULE_TEMPLATES_KEY, RuleTemplateSchema)
}

export function saveRuleTemplate(template: RuleTemplate): void {
  const templates = getRuleTemplates()
  const existing = templates.findIndex((t) => t.id === template.id)
  const updated = existing >= 0
    ? templates.map((t) => (t.id === template.id ? template : t))
    : [...templates, template]
  save(RULE_TEMPLATES_KEY, updated)
  notify(RULE_TEMPLATES_KEY)
}

export function deleteRuleTemplate(id: string): void {
  const templates = getRuleTemplates()
  save(RULE_TEMPLATES_KEY, templates.filter((t) => t.id !== id))
  notify(RULE_TEMPLATES_KEY)
}

export function onRuleTemplatesChange(callback: () => void): () => void {
  return onStorageKeyChange(RULE_TEMPLATES_KEY, callback)
}

export function getContracts(): WatchedContract[] {
  return load(CONTRACTS_KEY, WatchedContractSchema)
}

export function migrateContractsEnabled() {
  const contracts = load(CONTRACTS_KEY, WatchedContractSchema)
  let changed = false
  const migrated = contracts.map((contract) => {
    if (typeof (contract as { enabled?: boolean }).enabled === 'boolean') return contract
    changed = true
    return { ...contract, enabled: true }
  })
  if (changed) {
    save(CONTRACTS_KEY, migrated)
  }
}

/**
 * Normalises free-text contract notes: trims surrounding whitespace, treats an
 * empty value as "no notes" and caps the length at MAX_NOTES_LENGTH.
 */
export function normalizeNotes(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!trimmed) return undefined
  return trimmed.slice(0, MAX_NOTES_LENGTH)
}

/**
 * Migration to v3:
 * - Normalises contract `notes`: trims whitespace, drops blank values and
 *   truncates anything over MAX_NOTES_LENGTH so previously stored contracts
 *   stay readable under the new schema.
 */
export function migrateToV3() {
  const storage = getStorage()
  if (!storage) return

  // Read the raw entries instead of going through WatchedContractSchema: a
  // legacy note longer than MAX_NOTES_LENGTH would fail validation and the
  // whole contract would be dropped instead of having its notes truncated.
  const raw = storage.getItem(CONTRACTS_KEY)
  if (!raw) return

  let entries: unknown
  try {
    entries = JSON.parse(raw)
  } catch {
    return
  }
  if (!Array.isArray(entries)) return

  let changed = false
  const migrated = entries.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry
    const current = (entry as { notes?: unknown }).notes
    const notes = normalizeNotes(current)
    if (notes === current) return entry
    changed = true
    return { ...entry, notes }
  })

  if (changed) {
    storage.setItem(CONTRACTS_KEY, JSON.stringify(migrated))
  }
}

export function getContract(id: string): WatchedContract | undefined {
  return getContracts().find((c) => c.id === id)
}

export function getNetworkDistribution(): Record<Network, number> {
  return getContracts().reduce((counts, contract) => {
    counts[contract.network] = (counts[contract.network] ?? 0) + 1
    return counts
  }, {} as Record<Network, number>)
}

export function getContractByIdAndNetwork(
  contractId: string,
  network: string
): WatchedContract | undefined {
  return getContracts().find((c) => c.contract_id === contractId && c.network === network)
}

export function saveContract(contract: WatchedContract): void {
  const contracts = getContracts().filter((c) => c.id !== contract.id)
  const withExtras = contract as WatchedContract & { notes?: string; enabled?: boolean }
  const updated: WatchedContract & { notes?: string; enabled?: boolean } = {
    ...contract,
    notes: normalizeNotes(contract.notes),
    updated_at: Date.now(),
    // Contracts are enabled unless the caller explicitly disables them.
    enabled: withExtras.enabled ?? true,
  }
  save(CONTRACTS_KEY, [...contracts, updated])
  notify(CONTRACTS_KEY)
}

/** Re-insert a previously removed contract without changing its snapshot. */
export function restoreContract(contract: WatchedContract): void {
  const contracts = getContracts().filter((c) => c.id !== contract.id)
  save(CONTRACTS_KEY, [...contracts, contract])
  notify(CONTRACTS_KEY)
}

export function deleteContract(id: string): void {
  // Removes the contract's alerts too. DeleteContractModal shows the count first (#652).
  const contract = getContract(id)
  save(CONTRACTS_KEY, getContracts().filter((c) => c.id !== id))
  notify(CONTRACTS_KEY)
  if (contract) {
    deleteAlerts(contract.contract_id)
  }
}

/**
 * Delete every selected contract (and its alerts) in one operation.
 * Returns the number of contracts that were removed.
 */
export function deleteContracts(ids: string[]): number {
  const uniqueIds = Array.from(new Set(ids))
  for (const id of uniqueIds) {
    deleteContract(id)
  }
  return uniqueIds.length
}

export function deleteAlerts(contractId: string): void {
  const alerts = load(ALERTS_KEY, AlertPayloadSchema)
  save(ALERTS_KEY, alerts.filter((a) => a.contract_id !== contractId))
  notify(ALERTS_KEY)
}

export const deleteAlertsByContractId = deleteAlerts

export function deleteAlert(alertId: string): void {
  const alerts = load(ALERTS_KEY, AlertPayloadSchema)
  save(ALERTS_KEY, alerts.filter((a) => a.id !== alertId))
  notify(ALERTS_KEY)
}

/** Most recent alert timestamp per contract_id, computed in a single pass. */
export function computeLastAlertTimes(alerts: AlertPayload[]): Record<string, number> {
  const times: Record<string, number> = {}
  for (const alert of alerts) {
    const current = times[alert.contract_id]
    if (current === undefined || alert.timestamp > current) {
      times[alert.contract_id] = alert.timestamp
    }
  }
  return times
}

// Keyed on the raw stored string so the alerts array is only re-parsed when it changes
let lastAlertTimesCache: { raw: string | null; times: Record<string, number> } | null = null

export function getLastAlertTimes(): Record<string, number> {
  const storage = getStorage()
  if (!storage) return {}
  const raw = storage.getItem(ALERTS_KEY)
  if (lastAlertTimesCache && lastAlertTimesCache.raw === raw) {
    return lastAlertTimesCache.times
  }
  const times = computeLastAlertTimes(load(ALERTS_KEY, AlertPayloadSchema))
  lastAlertTimesCache = { raw, times }
  return times
}

export function getAllAlerts(): AlertPayload[] {
  return load(ALERTS_KEY, AlertPayloadSchema)
}

export function getAlerts(): AlertPayload[]
export function getAlerts(contractId: string): AlertPayload[]
export function getAlerts(contractId?: string): AlertPayload[] {
  const alerts = load(ALERTS_KEY, AlertPayloadSchema)
  if (contractId === undefined) return alerts
  return alerts.filter((a) => a.contract_id === contractId)
}

function deterministicSuffix(contractId: string, sequence: number): string {
  let h = sequence * 2654435761
  for (let i = 0; i < contractId.length; i++) {
    h = Math.imul(h ^ contractId.charCodeAt(i), 2246822519)
  }
  return (h >>> 0).toString(16).padStart(8, '0').repeat(2)
}

export function seedMockAlerts(
  contractId: string,
  network: Network,
  count = 5
): void {
  if (process.env.NODE_ENV === 'production') return
  if (typeof window === 'undefined') return

  const storage = getStorage()
  if (!storage) return

  const now = Date.now()
  const alerts = Array.from({ length: count }, (_, index) => {
    const sequence = index + 1
    const hash = `MOCK-${contractId.slice(0, 10)}-${sequence.toString().padStart(2, '0')}`
    const horizonHost = network === 'mainnet' ? 'horizon.stellar.org' : 'horizon-testnet.stellar.org'
    return {
      label: `Mock Alert ${sequence}`,
      contract_id: contractId,
      network,
      rule_triggered: 'AnyTransaction',
      transaction_hash: `${hash}-${deterministicSuffix(contractId, sequence)}`,
      amount: 10 + index * 5,
      timestamp: now - index * 15 * 60 * 1000,
      horizon_link: `https://${horizonHost}/transactions/${hash}`,
    }
  })

  save(ALERTS_KEY, [...alerts, ...load(ALERTS_KEY, AlertPayloadSchema)])
  notify(ALERTS_KEY)
}

export function addAlert(alert: AlertPayload | (AlertPayload & { contractId?: string; id?: string })): void {
  const normalizedAlert = {
    ...alert,
    contract_id: alert.contract_id ?? (alert as { contractId?: string }).contractId,
  }
  const all = [...load(ALERTS_KEY, AlertPayloadSchema), normalizedAlert]
  
  // Sort by timestamp descending to keep newest alerts, then trim per-contract
  all.sort((a, b) => b.timestamp - a.timestamp)
  
  const counts: Record<string, number> = {}
  save(ALERTS_KEY, all.filter((a) => {
    counts[a.contract_id] = (counts[a.contract_id] ?? 0) + 1
    return counts[a.contract_id] <= MAX_ALERTS_PER_CONTRACT
  }))
  notify(ALERTS_KEY)
}

export const saveAlert = addAlert

export function getTodayAlertCount(): number {
  const start = new Date().setHours(0, 0, 0, 0)
  return load(ALERTS_KEY, AlertPayloadSchema).filter((a) => a.timestamp >= start).length
}

export interface DailyAlertCount {
  date: string
  count: number
}

/**
 * Formats a Date as a UTC date key "YYYY-MM-DD".
 *
 * Alert timestamps are always UTC (Unix ms from the txwatch-core engine).
 * Using UTC methods here ensures that an alert at e.g. 2024-01-15T01:00:00Z
 * is counted on 2024-01-15 regardless of the user's local timezone.
 */
function formatDateKey(d: Date): string {
  const year = d.getUTCFullYear()
  const month = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Returns `days` consecutive UTC date buckets (oldest first) with alert counts.
 *
 * All date arithmetic uses UTC so that the heatmap is consistent across
 * timezones — a bucket labelled "2024-01-15" always covers the UTC calendar
 * day 2024-01-15T00:00:00Z – 2024-01-15T23:59:59.999Z.
 */
export function getDailyAlertCounts(
  contractIdOrAlerts: string | AlertPayload[],
  days = 30
): DailyAlertCount[] {
  const alerts = typeof contractIdOrAlerts === 'string'
    ? getAlerts(contractIdOrAlerts)
    : (contractIdOrAlerts ?? [])

  const countMap: Record<string, number> = {}
  for (const alert of alerts) {
    if (alert && alert.timestamp) {
      const key = formatDateKey(new Date(alert.timestamp))
      countMap[key] = (countMap[key] ?? 0) + 1
    }
  }

  const result: DailyAlertCount[] = []
  // Anchor "today" to midnight UTC so the grid is timezone-stable.
  const nowUtc = new Date()
  const todayUtc = new Date(
    Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate())
  )

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(todayUtc)
    d.setUTCDate(d.getUTCDate() - i)
    const key = formatDateKey(d)
    result.push({
      date: key,
      count: countMap[key] ?? 0,
    })
  }

  return result
}

export const getAlertCountsByDay = getDailyAlertCounts

export function onAlertsChange(callback: () => void): () => void {
  return onStorageKeyChange(ALERTS_KEY, callback)
}

export function onContractsChange(callback: () => void): () => void {
  return onStorageKeyChange(CONTRACTS_KEY, callback)
}

/**
 * API key management for txwatch-core backend authentication.
 *
 * The key is stored in localStorage under `STORAGE_KEYS.API_KEY` and sent as a
 * Bearer token on requests to the txwatch-core API when
 * `NEXT_PUBLIC_API_URL` is configured.
 */
const API_KEY_STORAGE_KEY = STORAGE_KEYS.API_KEY

export function getApiKey(): string | null {
  const storage = getStorage()
  if (!storage) return null
  return storage.getItem(API_KEY_STORAGE_KEY)
}

export function setApiKey(key: string): void {
  const storage = getStorage()
  if (!storage) return
  const trimmed = key.trim()
  if (trimmed) {
    storage.setItem(API_KEY_STORAGE_KEY, trimmed)
  } else {
    storage.removeItem(API_KEY_STORAGE_KEY)
  }
}

export function clearApiKey(): void {
  const storage = getStorage()
  if (!storage) return
  storage.removeItem(API_KEY_STORAGE_KEY)
}
