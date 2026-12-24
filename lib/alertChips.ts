import type { AlertPayload, AlertRule, DeliveryStatus } from '@/types'

/**
 * Quick-filter chips for one contract's alert history (#823).
 *
 * Chips are derived from the contract's own rule set and from the delivery
 * statuses that actually appear on its alerts. Only one chip is active at a
 * time. The predicates here are shared, so the chips and any feed-level
 * filter apply the same meaning to the same alert.
 */
export type AlertChip =
  | { kind: 'rule'; ruleType: string }
  | { kind: 'status'; status: DeliveryStatus }
  | { kind: 'recent' }

export const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000

const DELIVERY_STATUSES: readonly DeliveryStatus[] = ['delivered', 'retrying', 'failed']

export function chipKey(chip: AlertChip): string {
  if (chip.kind === 'rule') return `rule:${chip.ruleType}`
  if (chip.kind === 'status') return `status:${chip.status}`
  return 'recent'
}

/** Parses a key produced by chipKey. Returns null for anything unrecognised. */
export function parseChipKey(key: string | null | undefined): AlertChip | null {
  if (!key) return null
  if (key === 'recent') return { kind: 'recent' }
  if (key.startsWith('rule:') && key.length > 'rule:'.length) {
    return { kind: 'rule', ruleType: key.slice('rule:'.length) }
  }
  if (key.startsWith('status:')) {
    const status = key.slice('status:'.length) as DeliveryStatus
    if (DELIVERY_STATUSES.includes(status)) return { kind: 'status', status }
  }
  return null
}

/**
 * Chips for a contract: one per distinct rule type in its rules (rule order),
 * one per delivery status present on its alerts (fixed order), and the
 * recent-window chip.
 */
export function deriveAlertChips(rules: AlertRule[], alerts: AlertPayload[]): AlertChip[] {
  const chips: AlertChip[] = []
  const seenRules = new Set<string>()
  for (const rule of rules) {
    if (seenRules.has(rule.type)) continue
    seenRules.add(rule.type)
    chips.push({ kind: 'rule', ruleType: rule.type })
  }
  const presentStatuses = new Set(
    alerts.map((alert) => alert.delivery_status).filter((s): s is DeliveryStatus => s !== undefined)
  )
  for (const status of DELIVERY_STATUSES) {
    if (presentStatuses.has(status)) chips.push({ kind: 'status', status })
  }
  chips.push({ kind: 'recent' })
  return chips
}

/** Whether one alert satisfies one chip. `now` is injectable for tests. */
export function matchesChip(alert: AlertPayload, chip: AlertChip, now: number = Date.now()): boolean {
  if (chip.kind === 'rule') return alert.rule_triggered === chip.ruleType
  if (chip.kind === 'status') return alert.delivery_status === chip.status
  return now - alert.timestamp <= RECENT_WINDOW_MS
}

export function filterAlertsByChip(
  alerts: AlertPayload[],
  chip: AlertChip | null,
  now: number = Date.now()
): AlertPayload[] {
  if (!chip) return alerts
  return alerts.filter((alert) => matchesChip(alert, chip, now))
}
