'use client'

import { AlertRule } from '@/types'
import { STORAGE_KEYS } from '@/lib/storageKeys'

export const SNOOZE_DURATIONS_MS = {
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '4h': 4 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
} as const

export type SnoozeDurationKey = keyof typeof SNOOZE_DURATIONS_MS

export interface SnoozeEntry {
  /** Stable key: `${contractId}::${ruleKey}` */
  id: string
  contractId: string
  ruleKey: string
  ruleType: string
  ruleName?: string
  ruleLabel: string
  createdAt: number
  until: number
}

type SnoozeMap = Record<string, SnoozeEntry>

const KEY = STORAGE_KEYS.SNOOZES
const listeners = new Set<() => void>()

function getStorage(): Storage | undefined {
  if (typeof window !== 'undefined') return window.localStorage
  return (globalThis as unknown as { localStorage?: Storage }).localStorage
}

function notify(): void {
  for (const l of Array.from(listeners)) {
    try { l() } catch { /* ignore */ }
  }
}

function readAll(): SnoozeMap {
  const storage = getStorage()
  if (!storage) return {}
  try {
    const raw = storage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: SnoozeMap = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue
      const e = v as Partial<SnoozeEntry>
      if (
        typeof e.contractId === 'string' &&
        typeof e.ruleKey === 'string' &&
        typeof e.until === 'number' &&
        typeof e.createdAt === 'number'
      ) {
        out[k] = {
          id: typeof e.id === 'string' ? e.id : k,
          contractId: e.contractId,
          ruleKey: e.ruleKey,
          ruleType: typeof (e as any).ruleType === 'string' ? (e as any).ruleType : '',
          ruleName: typeof (e as any).ruleName === 'string' ? (e as any).ruleName : undefined,
          ruleLabel: typeof e.ruleLabel === 'string' ? e.ruleLabel : e.ruleKey,
          createdAt: e.createdAt,
          until: e.until,
        }
      }
    }
    return out
  } catch {
    return {}
  }
}

function writeAll(map: SnoozeMap): void {
  const storage = getStorage()
  if (!storage) return
  storage.setItem(KEY, JSON.stringify(map))
  notify()
}

export function ruleSnoozeKey(rule: AlertRule): string {
  // Stable identity from rule semantics (not display-only fields like name).
  const obj = {
    type: rule.type,
    threshold_xlm: rule.threshold_xlm ?? null,
    asset: rule.asset ?? null,
    threshold: rule.threshold ?? null,
    threshold_stroops: rule.threshold_stroops ?? null,
    function_name: rule.function_name ?? null,
    min_count: rule.min_count ?? null,
    function_names: rule.function_names ?? null,
    source_account: rule.source_account ?? null,
    min_signers: rule.min_signers ?? null,
    hours_utc: rule.hours_utc ?? null,
    weekdays: rule.weekdays ?? null,
    wrap_rule: rule.wrap_rule ?? null,
  }
  return JSON.stringify(obj)
}

export function snoozeId(contractId: string, ruleKey: string): string {
  return `${contractId}::${ruleKey}`
}

export function getSnoozes(now = Date.now()): SnoozeEntry[] {
  return Object.values(readAll()).filter((e) => e.until > now)
}

export function getSnooze(contractId: string, ruleKey: string, now = Date.now()): SnoozeEntry | null {
  const entry = readAll()[snoozeId(contractId, ruleKey)]
  if (!entry) return null
  if (entry.until <= now) return null
  return entry
}



/** Match a stored alert against active snoozes for its contract.
 *  Matches by contract + rule type and, when a rule name is present on both sides, by name.
 *  This keeps suppression stable for named rules and conservative for unnamed ones. */
export function isAlertSnoozed(
  alert: { contract_id: string; rule_triggered: string; rule_name?: string },
  now = Date.now(),
): boolean {
  const active = getSnoozes(now).filter((s) => s.contractId === alert.contract_id)
  if (active.length === 0) return false
  return active.some((s) => {
    if (s.ruleType !== alert.rule_triggered) return false
    if (s.ruleName && alert.rule_name) return s.ruleName === alert.rule_name
    if (s.ruleName && !alert.rule_name) return false
    // Unnamed snooze suppresses same-type alerts for that contract (best-effort when rule ids aren't present on alerts).
    return !s.ruleName
  })
}
export function isRuleSnoozed(contractId: string, ruleKey: string, now = Date.now()): boolean {
  return getSnooze(contractId, ruleKey, now) !== null
}

export function snoozeRule(
  contractId: string,
  rule: AlertRule,
  durationMs: number,
  now = Date.now(),
): SnoozeEntry {
  const ruleKey = ruleSnoozeKey(rule)
  const id = snoozeId(contractId, ruleKey)
  const entry: SnoozeEntry = {
    id,
    contractId,
    ruleKey,
    ruleType: rule.type,
    ruleName: rule.name,
    ruleLabel: rule.name || rule.type,
    createdAt: now,
    until: now + durationMs,
  }
  const map = readAll()
  map[id] = entry
  writeAll(map)
  return entry
}

export function cancelSnooze(contractId: string, ruleKey: string): boolean {
  const map = readAll()
  const id = snoozeId(contractId, ruleKey)
  if (!map[id]) return false
  delete map[id]
  writeAll(map)
  return true
}

export function clearExpiredSnoozes(now = Date.now()): number {
  const map = readAll()
  let removed = 0
  for (const [k, v] of Object.entries(map)) {
    if (v.until <= now) {
      delete map[k]
      removed++
    }
  }
  if (removed > 0) writeAll(map)
  return removed
}

export function purgeOrphanedSnoozes(validContractIds: Set<string>): number {
  const map = readAll()
  let removed = 0
  for (const [k, v] of Object.entries(map)) {
    if (!validContractIds.has(v.contractId)) {
      delete map[k]
      removed++
    }
  }
  if (removed > 0) writeAll(map)
  return removed
}

/** Remove expired or orphaned snoozes. Returns counts for maintenance reporting. */
export function cleanupSnoozes(
  validContractIds: Set<string>,
  now = Date.now(),
): { expired: number; orphaned: number } {
  const map = readAll()
  let expired = 0
  let orphaned = 0
  for (const [k, v] of Object.entries(map)) {
    if (v.until <= now) {
      delete map[k]
      expired++
    } else if (!validContractIds.has(v.contractId)) {
      delete map[k]
      orphaned++
    }
  }
  if (expired > 0 || orphaned > 0) writeAll(map)
  return { expired, orphaned }
}

export function onSnoozesChange(callback: () => void): () => void {
  listeners.add(callback)
  const handler = (e: StorageEvent) => {
    if (e.key === KEY) callback()
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', handler)
  return () => {
    listeners.delete(callback)
    if (typeof window !== 'undefined') window.removeEventListener('storage', handler)
  }
}

export function formatSnoozeRemaining(until: number, now = Date.now()): string {
  const ms = Math.max(0, until - now)
  const totalSec = Math.ceil(ms / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}
