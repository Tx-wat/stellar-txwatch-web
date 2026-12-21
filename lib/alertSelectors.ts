import { AlertPayload, AlertRuleType, Network, WatchedContract } from '@/types'

export interface DailyAlertBucket {
  date: string
  count: number
}

/** Shared range-preset vocabulary for the dashboard and compare-view summaries. */
export type AlertRangePreset = '24h' | '7d' | '30d' | 'all'

export const ALERT_RANGE_PRESET_MS: Record<Exclude<AlertRangePreset, 'all'>, number> = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
}

export const ALERT_RANGE_PRESET_LABELS: Record<AlertRangePreset, string> = {
  '24h': 'Last 24h',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  all: 'All time',
}

/** Filters alerts to those within a preset window ending now. 'all' is a no-op passthrough. */
export function selectAlertsInRange(alerts: AlertPayload[], preset: AlertRangePreset): AlertPayload[] {
  if (preset === 'all') return alerts
  const cutoff = Date.now() - ALERT_RANGE_PRESET_MS[preset]
  return alerts.filter((a) => a.timestamp >= cutoff)
}

type AnyFn = (...args: unknown[]) => unknown

function memoizeByArray<TArg extends object, TResult>(fn: (arg: TArg) => TResult): (arg: TArg) => TResult {
  const cache = new WeakMap<object, TResult>()
  return (arg: TArg) => {
    const key = arg as object
    if (cache.has(key)) return cache.get(key) as TResult
    const result = fn(arg)
    cache.set(key, result)
    return result
  }
}

function memoizeByArrayAndScalar<TArg extends object, TScalar extends string | number, TResult>(
  fn: (arg: TArg, scalar: TScalar) => TResult
): (arg: TArg, scalar: TScalar) => TResult {
  const cache = new WeakMap<object, Map<TScalar, TResult>>()
  return (arg: TArg, scalar: TScalar) => {
    const key = arg as object
    let inner = cache.get(key)
    if (!inner) {
      inner = new Map<TScalar, TResult>()
      cache.set(key, inner)
    }
    if (inner.has(scalar)) return inner.get(scalar) as TResult
    const result = fn(arg, scalar)
    inner.set(scalar, result)
    return result
  }
}

/** Per-rule-type counts. Memoized by alerts array identity. */
export const selectAlertCountsByRuleType = memoizeByArray((alerts: AlertPayload[]): Record<AlertRuleType, number> => {
  const counts = {} as Record<AlertRuleType, number>
  for (const a of alerts) {
    counts[a.rule_triggered] = (counts[a.rule_triggered] ?? 0) + 1
  }
  return counts
})

/** Per-network counts. Memoized by alerts array identity. */
export const selectAlertCountsByNetwork = memoizeByArray((alerts: AlertPayload[]): Record<Network, number> => {
  const counts = {} as Record<Network, number>
  for (const a of alerts) {
    const net = a.network as Network
    counts[net] = (counts[net] ?? 0) + 1
  }
  return counts
})

/** Last alert timestamp per contract_id. Memoized by alerts array identity. */
export const selectLastAlertTimes = memoizeByArray((alerts: AlertPayload[]): Record<string, number> => {
  const times: Record<string, number> = {}
  for (const alert of alerts) {
    const current = times[alert.contract_id]
    if (current === undefined || alert.timestamp > current) {
      times[alert.contract_id] = alert.timestamp
    }
  }
  return times
})

function toUTCDateKey(ts: number): string {
  const d = new Date(ts)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Per-day alert buckets for the last N days (UTC), oldest->newest.
 * Memoized by (alerts array identity, days).
 */
export const selectDailyAlertBuckets = memoizeByArrayAndScalar(
  (alerts: AlertPayload[], days: number): DailyAlertBucket[] => {
    const safeDays = Math.max(1, Math.floor(days))
    const now = new Date()
    const todayUTC = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    const buckets: DailyAlertBucket[] = []
    const indexByDate = new Map<string, number>()

    for (let i = safeDays - 1; i >= 0; i--) {
      const d = new Date(todayUTC - i * 24 * 60 * 60 * 1000)
      const key = toUTCDateKey(d.getTime())
      indexByDate.set(key, buckets.length)
      buckets.push({ date: key, count: 0 })
    }

    const startMs = todayUTC - (safeDays - 1) * 24 * 60 * 60 * 1000
    const endMs = todayUTC + 24 * 60 * 60 * 1000
    for (const a of alerts) {
      if (a.timestamp < startMs || a.timestamp >= endMs) continue
      const key = toUTCDateKey(a.timestamp)
      const idx = indexByDate.get(key)
      if (idx !== undefined) buckets[idx].count += 1
    }
    return buckets
  }
)

/** Convenience: total count (identity-stable by virtue of being trivial; not memoized). */
export function selectTotalAlerts(alerts: AlertPayload[]): number {
  return alerts.length
}

/** Dedupe alerts by tx hash + timestamp + rule. Memoized by array identity. */
export const selectUniqueAlerts = memoizeByArray((alerts: AlertPayload[]): AlertPayload[] => {
  const seen = new Set<string>()
  const out: AlertPayload[] = []
  for (const a of alerts) {
    const key = `${a.transaction_hash}-${a.timestamp}-${a.rule_triggered}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(a)
  }
  return out
})

/** Shared sorted-desc timestamp axis across two alert arrays. Memoized by identity pair via nested WeakMap. */
const _sharedTsCache = new WeakMap<object, WeakMap<object, number[]>>()
export function selectSharedTimestamps(a: AlertPayload[], b: AlertPayload[]): number[] {
  let inner = _sharedTsCache.get(a as object)
  if (!inner) {
    inner = new WeakMap<object, number[]>()
    _sharedTsCache.set(a as object, inner)
  }
  const cached = inner.get(b as object)
  if (cached) return cached
  const set = new Set<number>()
  for (const x of a) set.add(x.timestamp)
  for (const x of b) set.add(x.timestamp)
  const result = Array.from(set).sort((x, y) => y - x)
  inner.set(b as object, result)
  return result
}


/** Per-network contract counts. Memoized by contracts array identity. */
export const selectContractCountsByNetwork = memoizeByArray((contracts: WatchedContract[]): Record<Network, number> => {
  const counts = {} as Record<Network, number>
  for (const c of contracts) {
    counts[c.network] = (counts[c.network] ?? 0) + 1
  }
  return counts
})

/** Per-group contract counts. Memoized by contracts array identity. */
export const selectContractCountsByGroup = memoizeByArray((contracts: WatchedContract[]): Record<string, number> => {
  const counts: Record<string, number> = {}
  for (const c of contracts) {
    const group = c.group?.trim() || 'Ungrouped'
    counts[group] = (counts[group] ?? 0) + 1
  }
  return counts
})
