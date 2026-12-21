import { describe, it, expect } from 'vitest'
import type { AlertPayload } from '@/types'
import {
  selectAlertCountsByNetwork,
  selectAlertCountsByRuleType,
  selectDailyAlertBuckets,
  selectLastAlertTimes,
  selectSharedTimestamps,
  selectUniqueAlerts,
} from '@/lib/alertSelectors'

function makeAlert(overrides: Partial<AlertPayload> & Pick<AlertPayload, 'timestamp' | 'contract_id' | 'rule_triggered' | 'network'>): AlertPayload {
  return {
    id: overrides.id ?? Math.random().toString(36).slice(2),
    transaction_hash: overrides.transaction_hash ?? `tx_${Math.random().toString(36).slice(2)}`,
    ...overrides,
  }
}

function bruteRuleCounts(alerts: AlertPayload[]) {
  const out: Record<string, number> = {}
  for (const a of alerts) out[a.rule_triggered] = (out[a.rule_triggered] ?? 0) + 1
  return out
}
function bruteNetworkCounts(alerts: AlertPayload[]) {
  const out: Record<string, number> = {}
  for (const a of alerts) out[a.network] = (out[a.network] ?? 0) + 1
  return out
}
function bruteLastTimes(alerts: AlertPayload[]) {
  const out: Record<string, number> = {}
  for (const a of alerts) {
    if (out[a.contract_id] === undefined || a.timestamp > out[a.contract_id]) out[a.contract_id] = a.timestamp
  }
  return out
}
function bruteDailyBuckets(alerts: AlertPayload[], days: number) {
  const now = new Date()
  const todayUTC = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const buckets: { date: string; count: number }[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(todayUTC - i * 86400000)
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
    buckets.push({ date: key, count: 0 })
  }
  const startMs = todayUTC - (days - 1) * 86400000
  const endMs = todayUTC + 86400000
  for (const a of alerts) {
    if (a.timestamp < startMs || a.timestamp >= endMs) continue
    const d = new Date(a.timestamp)
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
    const b = buckets.find((x) => x.date === key)
    if (b) b.count++
  }
  return buckets
}

function seededRand(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const ruleTypes = ['LargeTransfer', 'AdminFunctionCalled', 'AnyTransaction', 'FunctionCalled', 'TransactionFailed', 'HighFee'] as const
const networks = ['mainnet', 'testnet', 'futurenet'] as const

function randomAlerts(n: number, seed: number): AlertPayload[] {
  const r = seededRand(seed)
  const now = Date.now()
  return Array.from({ length: n }, (_, i) =>
    makeAlert({
      id: `a-${seed}-${i}`,
      transaction_hash: `tx-${Math.floor(r() * 20)}`,
      contract_id: `C${Math.floor(r() * 5)}`,
      rule_triggered: ruleTypes[Math.floor(r() * ruleTypes.length)],
      network: networks[Math.floor(r() * networks.length)],
      timestamp: now - Math.floor(r() * 40) * 86400000 + Math.floor(r() * 86400000),
    })
  )
}

describe('alertSelectors equivalence (randomized fixtures)', () => {
  const seeds = [1, 2, 3, 4, 5]
  for (const seed of seeds) {
    it(`matches brute force for seed ${seed}`, () => {
      const alerts = randomAlerts(60, seed)
      expect(selectAlertCountsByRuleType(alerts)).toEqual(bruteRuleCounts(alerts))
      expect(selectAlertCountsByNetwork(alerts)).toEqual(bruteNetworkCounts(alerts))
      expect(selectLastAlertTimes(alerts)).toEqual(bruteLastTimes(alerts))
      expect(selectDailyAlertBuckets(alerts, 30)).toEqual(bruteDailyBuckets(alerts, 30))
    })
  }

  it('handles empty arrays', () => {
    expect(selectAlertCountsByRuleType([])).toEqual({})
    expect(selectAlertCountsByNetwork([])).toEqual({})
    expect(selectLastAlertTimes([])).toEqual({})
    expect(selectDailyAlertBuckets([], 7)).toHaveLength(7)
    expect(selectDailyAlertBuckets([], 7).every((b) => b.count === 0)).toBe(true)
  })
})

describe('alertSelectors memoization (identity-keyed)', () => {
  it('returns same reference for same alerts array identity', () => {
    const alerts = randomAlerts(10, 99)
    const a1 = selectAlertCountsByRuleType(alerts)
    const a2 = selectAlertCountsByRuleType(alerts)
    expect(a1).toBe(a2)

    const n1 = selectAlertCountsByNetwork(alerts)
    const n2 = selectAlertCountsByNetwork(alerts)
    expect(n1).toBe(n2)

    const l1 = selectLastAlertTimes(alerts)
    const l2 = selectLastAlertTimes(alerts)
    expect(l1).toBe(l2)

    const d1 = selectDailyAlertBuckets(alerts, 30)
    const d2 = selectDailyAlertBuckets(alerts, 30)
    expect(d1).toBe(d2)
  })

  it('recomputes when array identity changes', () => {
    const alerts1 = randomAlerts(10, 42)
    const alerts2 = [...alerts1]
    const r1 = selectAlertCountsByRuleType(alerts1)
    const r2 = selectAlertCountsByRuleType(alerts2)
    expect(r1).not.toBe(r2)
    expect(r1).toEqual(r2)
  })
})

describe('selectUniqueAlerts / selectSharedTimestamps', () => {
  it('dedupes by tx+timestamp+rule', () => {
    const a = makeAlert({ id: '1', transaction_hash: 'tx1', timestamp: 100, contract_id: 'C1', rule_triggered: 'AnyTransaction', network: 'testnet' })
    const dup = { ...a, id: '2' }
    const b = makeAlert({ id: '3', transaction_hash: 'tx2', timestamp: 200, contract_id: 'C1', rule_triggered: 'AnyTransaction', network: 'testnet' })
    const out = selectUniqueAlerts([a, dup, b])
    expect(out).toHaveLength(2)
  })

  it('shared timestamps are desc unique union memoized by identity', () => {
    const a = [makeAlert({ timestamp: 100, contract_id: 'C1', rule_triggered: 'AnyTransaction', network: 'testnet' })]
    const b = [makeAlert({ timestamp: 200, contract_id: 'C2', rule_triggered: 'AnyTransaction', network: 'testnet' }), makeAlert({ timestamp: 100, contract_id: 'C2', rule_triggered: 'AnyTransaction', network: 'testnet' })]
    const t1 = selectSharedTimestamps(a, b)
    const t2 = selectSharedTimestamps(a, b)
    expect(t1).toBe(t2)
    expect(t1).toEqual([200, 100])
  })
})
