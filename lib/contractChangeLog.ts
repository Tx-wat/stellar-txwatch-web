/**
 * Per-contract configuration change log and the activity timeline that merges
 * it with alert events.
 *
 * Edit flows append a bounded entry (kind, short field summary, timestamp).
 * The detail page merges those entries with alerts into one newest-first list,
 * and each row names the tab it should deep-link to.
 */

import { STORAGE_KEYS } from '@/lib/storageKeys'
import { getStorage } from '@/lib/storage'
import type { AlertPayload } from '@/types'

export type ContractChangeKind = 'rules' | 'metadata' | 'webhook'

export interface ContractChange {
  id: string
  contract_id: string
  kind: ContractChangeKind
  summary: string
  timestamp: number
}

/** Tabs on the contract detail page that timeline rows can link to. */
export type ContractDetailTab = 'overview' | 'rules' | 'webhooks'

export type TimelineEntry =
  | { type: 'alert'; key: string; timestamp: number; tab: 'webhooks'; alert: AlertPayload }
  | { type: 'change'; key: string; timestamp: number; tab: ContractDetailTab; change: ContractChange }

/** Maximum changes kept per contract. Older entries are pruned on append. */
export const CHANGE_LOG_CAP = 50

/** Which tab a configuration change should open. */
export function tabForChange(kind: ContractChangeKind): ContractDetailTab {
  return kind === 'rules' ? 'rules' : 'overview'
}

/**
 * Append a change to a log and prune the contract's entries to the cap.
 * Returns a new array, newest first. Other contracts' entries are untouched.
 */
export function appendChange(
  log: ContractChange[],
  change: ContractChange,
  cap: number = CHANGE_LOG_CAP
): ContractChange[] {
  const others = log.filter((entry) => entry.contract_id !== change.contract_id)
  const own = log
    .filter((entry) => entry.contract_id === change.contract_id)
    .concat(change)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, Math.max(0, cap))
  return [...others, ...own]
}

/** Merge alerts and configuration changes for one contract, newest first. */
export function buildTimeline(
  alerts: AlertPayload[],
  changes: ContractChange[],
  contractId: string
): TimelineEntry[] {
  const alertEntries: TimelineEntry[] = alerts
    .filter((alert) => alert.contract_id === contractId)
    .map((alert) => ({
      type: 'alert' as const,
      key: `alert:${alert.timestamp}:${alert.transaction_hash}:${alert.rule_triggered}`,
      timestamp: alert.timestamp,
      tab: 'webhooks' as const,
      alert,
    }))

  const changeEntries: TimelineEntry[] = changes
    .filter((change) => change.contract_id === contractId)
    .map((change) => ({
      type: 'change' as const,
      key: `change:${change.id}`,
      timestamp: change.timestamp,
      tab: tabForChange(change.kind),
      change,
    }))

  return [...alertEntries, ...changeEntries].sort((a, b) => b.timestamp - a.timestamp)
}

function isChange(value: unknown): value is ContractChange {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.id === 'string' &&
    typeof v.contract_id === 'string' &&
    (v.kind === 'rules' || v.kind === 'metadata' || v.kind === 'webhook') &&
    typeof v.summary === 'string' &&
    typeof v.timestamp === 'number'
  )
}

export function getChangeLog(): ContractChange[] {
  try {
    const raw = getStorage()?.getItem(STORAGE_KEYS.CONTRACT_CHANGE_LOG)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isChange) : []
  } catch {
    return []
  }
}

/** Record a configuration change for a contract and persist the capped log. */
export function recordContractChange(
  contractId: string,
  kind: ContractChangeKind,
  summary: string,
  timestamp: number = Date.now()
): void {
  const change: ContractChange = {
    id: `${timestamp.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    contract_id: contractId,
    kind,
    summary: summary.slice(0, 200),
    timestamp,
  }
  try {
    const next = appendChange(getChangeLog(), change)
    getStorage()?.setItem(STORAGE_KEYS.CONTRACT_CHANGE_LOG, JSON.stringify(next))
  } catch {
    // Storage can be full or unavailable. The change log is best-effort.
  }
}
