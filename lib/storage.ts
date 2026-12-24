import { z } from 'zod'
import { WatchedContract, AlertPayload, Network, AppSettings } from '@/types'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { AlertRuleSchema, AlertPayloadSchema, WatchedContractSchema } from '@/lib/schemas'
import { emitStorageError, emitStorageWriteError, safeParseStorage } from '@/lib/storageLogger'
import {
  STORAGE_QUOTA_BYTES,
  MAX_ALERTS_PER_CONTRACT,
  ALERTS_RETENTION_DAYS,
  MAX_NOTES_LENGTH,
  STORAGE_CRITICAL_RATIO,
} from '@/lib/constants'

const CONTRACTS_KEY = STORAGE_KEYS.CONTRACTS
const ALERTS_KEY = STORAGE_KEYS.ALERTS
const SETTINGS_KEY = STORAGE_KEYS.SETTINGS
const RULE_TEMPLATES_KEY = STORAGE_KEYS.RULE_TEMPLATES
const STORAGE_VERSION_KEY = STORAGE_KEYS.STORAGE_VERSION
export const CURRENT_STORAGE_VERSION = 4

/**
 * Same-tab pub/sub registry. The browser `storage` event only fires in *other*
 * tabs/windows, so writes made in the current tab must notify listeners
 * directly. Keyed by storage key.
 */
const changeListeners = new Map<string, Set<() => void>>()

/**
 * Snapshot cache backing useSyncExternalStore-based hooks (#747).
 *
 * useSyncExternalStore requires getSnapshot() to return a referentially
 * stable value between calls unless the underlying data actually changed —
 * otherwise React re-renders in a loop. notify()/invalidateSnapshot() clear
 * the cached entry for a key so the next getSnapshot() call recomputes once.
 */
const snapshotCache = new Map<string, unknown>()

export function getSnapshot<T>(key: string, loader: () => T): T {
  if (!snapshotCache.has(key)) {
    snapshotCache.set(key, loader())
  }
  return snapshotCache.get(key) as T
}

export function invalidateSnapshot(key: string): void {
  snapshotCache.delete(key)
}

/**
 * Exported so storageMaintenance.ts can signal a change after a maintenance
 * pass mutates storage directly (bypassing save()), keeping
 * useSyncExternalStore-backed hooks (#747) in sync with background pruning.
 */
export function notify(key: string): void {
  invalidateSnapshot(key)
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
      // A cross-tab write already landed in localStorage; the current tab's
      // snapshot cache doesn't know that yet, so drop it before notifying.
      invalidateSnapshot(key)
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

export function getStorage(): Storage | undefined {
  if (typeof window !== 'undefined') return window.localStorage
  return (globalThis as unknown as { localStorage?: Storage }).localStorage
}

function getSessionStorage(): Storage | undefined {
  if (typeof window !== 'undefined') return window.sessionStorage
  return (globalThis as unknown as { sessionStorage?: Storage }).sessionStorage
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

/**
 * Effective retention bounds: user settings (#750) when present and valid,
 * falling back to the compile-time constants in lib/constants.ts.
 */
export function getEffectiveRetention(): {
  retentionDays: number
  perContractCap: number
  quotaCriticalRatio: number
} {
  const retention = getSettings().retention
  const retentionDays =
    typeof retention?.retentionDays === 'number' && retention.retentionDays > 0
      ? retention.retentionDays
      : ALERTS_RETENTION_DAYS
  const perContractCap =
    typeof retention?.perContractCap === 'number' && retention.perContractCap > 0
      ? retention.perContractCap
      : MAX_ALERTS_PER_CONTRACT
  const quotaCriticalRatio =
    typeof retention?.quotaBudgetPercent === 'number' &&
    retention.quotaBudgetPercent > 0 &&
    retention.quotaBudgetPercent <= 100
      ? retention.quotaBudgetPercent / 100
      : STORAGE_CRITICAL_RATIO
  return { retentionDays, perContractCap, quotaCriticalRatio }
}

function pruneOldAlerts(): void {
  const storage = getStorage()
  if (!storage) return
  const { retentionDays } = getEffectiveRetention()
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000
  const alerts = load(ALERTS_KEY, AlertPayloadSchema)
  const pruned = alerts.filter((a) => a.timestamp >= cutoff)
  if (pruned.length < alerts.length) {
    if (writeRaw(ALERTS_KEY, pruned, 'pruneOldAlerts')) {
      notify(ALERTS_KEY)
    }
  }
}

/** Raw, uncounted localStorage write shared by save() and the prune helpers above. */
function writeRaw<T>(key: string, data: T[], action: string, retry?: () => void): boolean {
  const storage = getStorage()
  if (!storage) return false
  try {
    storage.setItem(key, JSON.stringify(data))
    return true
  } catch (error) {
    emitStorageWriteError({ key, action, error, timestamp: new Date().toISOString(), retry })
    return false
  }
}

/**
 * Persists `data` under `key`, reporting (rather than throwing) on quota or
 * serialization failures (#749) so callers can leave the UI reflecting the
 * last-known-good state instead of a half-applied write. Returns whether the
 * write succeeded; callers should only notify()/invalidate on a true result.
 * The emitted failure event's retry() replays this exact save (including the
 * notify()), so a toast "Retry" action completes the whole intended mutation.
 */
function save<T>(key: string, data: T[], action: string): boolean {
  const storage = getStorage()
  if (!storage) return false

  if (key !== ALERTS_KEY) {
    pruneOldAlerts()
  }

  const retry = () => {
    if (save(key, data, action)) notify(key)
  }

  if (key === ALERTS_KEY) {
    const size = getStorageSize()
    const { perContractCap, quotaCriticalRatio } = getEffectiveRetention()
    if (size > STORAGE_QUOTA_BYTES * quotaCriticalRatio) {
      // Emergency quota trim: keep only perContractCap newest per contract
      const alerts = data as AlertPayload[]
      const sorted = [...alerts].sort((a, b) => b.timestamp - a.timestamp)
      const counts: Record<string, number> = {}
      data = sorted.filter((a) => {
        counts[a.contract_id] = (counts[a.contract_id] ?? 0) + 1
        return counts[a.contract_id] <= perContractCap
      }) as unknown as T[]
    }
    return writeRaw(key, data, action, retry)
  }

  if (!writeRaw(key, data, action, retry)) return false

  const { quotaCriticalRatio } = getEffectiveRetention()
  const size = getStorageSize()
  if (size > STORAGE_QUOTA_BYTES * quotaCriticalRatio) {
    // Prune old alerts if still over quota
    pruneOldAlerts()
  }
  return true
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

export const DEFAULT_SETTINGS: AppSettings = {
  explorer: 'stellar-expert',
  soundNotification: false,
  pushNotification: false,
  apiKeyStorageMode: 'local',
  streamTokenStorageMode: 'local',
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
    return { ...DEFAULT_SETTINGS, ...parsed }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: Partial<AppSettings>): AppSettings {
  const storage = getStorage()
  const merged = { ...getSettings(), ...settings }
  if (storage) {
    try {
      storage.setItem(SETTINGS_KEY, JSON.stringify(merged))
      // Same-tab listeners (StorageContext's onSettingsChange re-prune, #750)
      // only fired via the cross-tab `storage` event before this notify() —
      // a real pre-existing gap, fixed here as a direct prerequisite.
      notify(SETTINGS_KEY)
    } catch (error) {
      emitStorageWriteError({
        key: SETTINGS_KEY,
        action: 'saveSettings',
        error,
        timestamp: new Date().toISOString(),
        retry: () => saveSettings(settings),
      })
    }
  }
  return merged
}

export function onSettingsChange(callback: () => void): () => void {
  return onStorageKeyChange(SETTINGS_KEY, callback)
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
  if (save(RULE_TEMPLATES_KEY, updated, 'saveRuleTemplate')) {
    notify(RULE_TEMPLATES_KEY)
  }
}

export function deleteRuleTemplate(id: string): void {
  const templates = getRuleTemplates()
  if (save(RULE_TEMPLATES_KEY, templates.filter((t) => t.id !== id), 'deleteRuleTemplate')) {
    notify(RULE_TEMPLATES_KEY)
  }
}

export function onRuleTemplatesChange(callback: () => void): () => void {
  return onStorageKeyChange(RULE_TEMPLATES_KEY, callback)
}

export function getContracts(): WatchedContract[] {
  return load(CONTRACTS_KEY, WatchedContractSchema)
}

/**
 * Reference-stable contracts array for useSyncExternalStore (#747). Returns
 * the same array instance across calls until notify(CONTRACTS_KEY) fires.
 */
export function getContractsSnapshot(): WatchedContract[] {
  return getSnapshot(CONTRACTS_KEY, getContracts)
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
    save(CONTRACTS_KEY, migrated, 'migrateContractsEnabled')
    invalidateSnapshot(CONTRACTS_KEY)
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
    invalidateSnapshot(CONTRACTS_KEY)
  }
}

/**
 * Migration to v4 (#748):
 * - Backfills a stable `id` (derived from the core idempotency key shape
 *   {contract_id}:{transaction_hash}:{rule_type}) onto every stored alert
 *   that predates addAlert() assigning one, so dedupe/upsert/React-key logic
 *   can rely on every alert having an id.
 *
 * Reads the raw array directly (not through AlertPayloadSchema) so an entry
 * that would otherwise fail validation for an unrelated reason isn't dropped
 * by this migration specifically.
 */
export function migrateToV4() {
  const storage = getStorage()
  if (!storage) return

  const raw = storage.getItem(ALERTS_KEY)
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
    const e = entry as Record<string, unknown>
    if (typeof e.id === 'string' && e.id.length > 0) return entry
    const contract_id = typeof e.contract_id === 'string' ? e.contract_id : ''
    const transaction_hash = typeof e.transaction_hash === 'string' ? e.transaction_hash : ''
    const rule_triggered = typeof e.rule_triggered === 'string' ? e.rule_triggered : ''
    changed = true
    return { ...entry, id: deriveAlertId({ contract_id, transaction_hash, rule_triggered }) }
  })

  if (changed) {
    storage.setItem(ALERTS_KEY, JSON.stringify(migrated))
    invalidateSnapshot(ALERTS_KEY)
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
    updated_at: Date.now(),
    // Contracts are enabled unless the caller explicitly disables them.
    enabled: withExtras.enabled ?? true,
  }
  if (typeof withExtras.notes === 'string') {
    updated.notes = withExtras.notes.slice(0, MAX_NOTES_LENGTH)
  }
  if (save(CONTRACTS_KEY, [...contracts, updated], 'saveContract')) {
    notify(CONTRACTS_KEY)
  }
}

export type WebhookTestStatus = 'ok' | 'failed'

/**
 * Persist the outcome of a user-triggered webhook test on the contract
 * metadata. Performs a single load-modify-save so the status, timestamp and
 * `updated_at` are written atomically, then notifies contract listeners once.
 * Returns the updated contract, or `undefined` when the contract is unknown.
 */
export function saveWebhookTestOutcome(
  contractId: string,
  status: WebhookTestStatus,
  at: number = Date.now()
): WatchedContract | undefined {
  const contracts = getContracts()
  const index = contracts.findIndex((c) => c.id === contractId)
  if (index < 0) return undefined

  const updated: WatchedContract = {
    ...contracts[index],
    lastWebhookTestStatus: status,
    lastWebhookTestAt: at,
    updated_at: Date.now(),
  }
  const next = contracts.map((c, i) => (i === index ? updated : c))
  save(CONTRACTS_KEY, next)
  notify(CONTRACTS_KEY)
  return updated
}

/** Re-insert a previously removed contract without changing its snapshot. */
export function restoreContract(contract: WatchedContract): void {
  const contracts = getContracts().filter((c) => c.id !== contract.id)
  if (save(CONTRACTS_KEY, [...contracts, contract], 'restoreContract')) {
    notify(CONTRACTS_KEY)
  }
}

export function deleteContract(id: string): void {
  // Removes the contract's alerts too. DeleteContractModal shows the count first (#652).
  const contract = getContract(id)
  if (save(CONTRACTS_KEY, getContracts().filter((c) => c.id !== id), 'deleteContract')) {
    notify(CONTRACTS_KEY)
    if (contract) {
      deleteAlerts(contract.contract_id)
    }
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
  if (save(ALERTS_KEY, alerts.filter((a) => a.contract_id !== contractId), 'deleteAlerts')) {
    notify(ALERTS_KEY)
  }
}

export const deleteAlertsByContractId = deleteAlerts

export function deleteAlert(alertId: string): void {
  const alerts = load(ALERTS_KEY, AlertPayloadSchema)
  if (save(ALERTS_KEY, alerts.filter((a) => a.id !== alertId), 'deleteAlert')) {
    notify(ALERTS_KEY)
  }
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

/** Number of alerts per contract_id, computed in a single pass (#200). */
export function computeAlertCounts(alerts: AlertPayload[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const alert of alerts) {
    counts[alert.contract_id] = (counts[alert.contract_id] ?? 0) + 1
  }
  return counts
}

export function getAlertCounts(): Record<string, number> {
  return computeAlertCounts(load(ALERTS_KEY, AlertPayloadSchema))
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

/**
 * Reference-stable alerts array for useSyncExternalStore (#747). Returns the
 * same array instance across calls until notify(ALERTS_KEY) fires; per-contract
 * and other derived views should be computed from this with useMemo rather
 * than caching another entry per contractId here.
 */
export function getAllAlertsSnapshot(): AlertPayload[] {
  return getSnapshot(ALERTS_KEY, getAllAlerts)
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

/**
 * FNV-1a 32-bit hash. Deterministic and fast; collisions are acceptable here
 * since (contract_id, transaction_hash, rule_type) is already a core-guaranteed
 * unique tuple — the hash only shortens it into a compact, stable id.
 */
function fnv1a(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/**
 * Derives a stable alert id from core's webhook idempotency key shape
 * ({contract_id}:{transaction_hash}:{rule_type}) (#748). Used both at ingest
 * and to backfill legacy alerts that predate stored ids, so the same logical
 * alert always resolves to the same id regardless of when it was computed —
 * which is what makes upsert-on-delivery-status-change and re-ingest dedupe
 * work across the migration boundary.
 */
export function deriveAlertId(
  alert: Pick<AlertPayload, 'contract_id' | 'transaction_hash' | 'rule_triggered'>
): string {
  return fnv1a(`${alert.contract_id}:${alert.transaction_hash}:${alert.rule_triggered}`)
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
    const transaction_hash = `${hash}-${deterministicSuffix(contractId, sequence)}`
    const rule_triggered = 'AnyTransaction'
    return {
      id: deriveAlertId({ contract_id: contractId, transaction_hash, rule_triggered }),
      label: `Mock Alert ${sequence}`,
      contract_id: contractId,
      network,
      rule_triggered,
      transaction_hash,
      amount: 10 + index * 5,
      timestamp: now - index * 15 * 60 * 1000,
      horizon_link: `https://${horizonHost}/transactions/${hash}`,
    }
  })

  if (save(ALERTS_KEY, [...alerts, ...load(ALERTS_KEY, AlertPayloadSchema)], 'seedMockAlerts')) {
    notify(ALERTS_KEY)
  }
}

/**
 * Appends a new alert, or — when its derived/stored id matches an alert
 * already on disk — updates that entry in place (#748). This is what makes
 * a webhook delivery-status update (e.g. retrying -> delivered) replace the
 * existing row instead of appending a duplicate, and makes re-ingesting the
 * same core event idempotent.
 */
export function addAlert(alert: AlertPayload | (AlertPayload & { contractId?: string; id?: string })): void {
  const contract_id = alert.contract_id ?? (alert as { contractId?: string }).contractId ?? ''
  const id = alert.id ?? deriveAlertId({ ...alert, contract_id })
  const normalizedAlert: AlertPayload = { ...alert, contract_id, id }

  const existing = load(ALERTS_KEY, AlertPayloadSchema)
  const matchIndex = existing.findIndex((a) => a.id === id)
  const all =
    matchIndex === -1
      ? [...existing, normalizedAlert]
      : existing.map((a, i) => (i === matchIndex ? normalizedAlert : a))

  // Sort by timestamp descending to keep newest alerts, then trim per-contract
  all.sort((a, b) => b.timestamp - a.timestamp)

  const { perContractCap } = getEffectiveRetention()
  const counts: Record<string, number> = {}
  if (save(ALERTS_KEY, all.filter((a) => {
    counts[a.contract_id] = (counts[a.contract_id] ?? 0) + 1
    return counts[a.contract_id] <= perContractCap
  }), 'addAlert')) {
    notify(ALERTS_KEY)
  }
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

// ── Recently Viewed (pins + clear-all) ────────────────────────────────────────

const RECENTLY_VIEWED_KEY = STORAGE_KEYS.RECENTLY_VIEWED
const MAX_PINNED_RECENT = 50

const RecentEntrySchema = z.object({
  id: z.string(),
  viewedAt: z.number(),
})

type RecentEntry = z.infer<typeof RecentEntrySchema>

/**
 * Reads the raw recently-viewed payload. Entries that do not match the
 * expected shape are left untouched so unmanaged data is never dropped.
 */
function readRecentlyViewedRaw(): { entries: unknown[]; pins: string[] } {
  const storage = getStorage()
  if (!storage) return { entries: [], pins: [] }
  const raw = storage.getItem(RECENTLY_VIEWED_KEY)
  if (!raw) return { entries: [], pins: [] }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed)) {
      return { entries: parsed, pins: [] }
    }
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as { entries?: unknown; pins?: unknown }
      const entries = Array.isArray(obj.entries) ? obj.entries : []
      const pins = Array.isArray(obj.pins)
        ? obj.pins.filter((p): p is string => typeof p === 'string')
        : []
      return { entries, pins }
    }
  } catch {
    // Corrupt payload: treat as empty rather than throwing on read.
  }
  return { entries: [], pins: [] }
}

function writeRecentlyViewed(entries: unknown[], pins: string[]): void {
  const storage = getStorage()
  if (!storage) return
  const boundedPins = Array.from(new Set(pins)).slice(0, MAX_PINNED_RECENT)
  storage.setItem(
    RECENTLY_VIEWED_KEY,
    JSON.stringify({ entries, pins: boundedPins })
  )
  notify(RECENTLY_VIEWED_KEY)
}

export function getRecentlyViewedPins(): string[] {
  return readRecentlyViewedRaw().pins
}

export function setRecentlyViewedPins(pins: string[]): void {
  const { entries } = readRecentlyViewedRaw()
  writeRecentlyViewed(entries, pins)
}

export function pinRecentlyViewed(id: string): void {
  const { entries, pins } = readRecentlyViewedRaw()
  if (pins.includes(id)) return
  writeRecentlyViewed(entries, [id, ...pins])
}

export function unpinRecentlyViewed(id: string): void {
  const { entries, pins } = readRecentlyViewedRaw()
  if (!pins.includes(id)) return
  writeRecentlyViewed(entries, pins.filter((p) => p !== id))
}

/**
 * Removes non-pinned recents while retaining pinned entries. Entries that do
 * not match the managed shape are preserved verbatim.
 */
export function clearRecentlyViewed(): void {
  const { entries, pins } = readRecentlyViewedRaw()
  const pinSet = new Set(pins)
  const retained = entries.filter((entry) => {
    const result = RecentEntrySchema.safeParse(entry)
    if (!result.success) return true
    return pinSet.has(result.data.id)
  })
  writeRecentlyViewed(retained, pins)
}

export function onRecentlyViewedChange(callback: () => void): () => void {
  return onStorageKeyChange(RECENTLY_VIEWED_KEY, callback)
}

/**
 * API key management for txwatch-core backend authentication.
 * Credentials can use persistent localStorage or tab-scoped sessionStorage.
 */
export type {
  CredentialStorageMode,
} from '@/lib/credentialStorage'
export {
  getApiKey,
  setApiKey,
  clearApiKey,
  getApiKeyStorageMode,
  setApiKeyStorageMode,
  getStreamToken,
  setStreamToken,
  clearStreamToken,
  getStreamTokenStorageMode,
  setStreamTokenStorageMode,
} from '@/lib/credentialStorage'
