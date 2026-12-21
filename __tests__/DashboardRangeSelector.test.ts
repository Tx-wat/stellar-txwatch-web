import { describe, it, expect } from 'vitest'
import { filterByDashboardRange, isDashboardRangePreset, RANGE_OPTIONS } from '@/app/dashboard/page'
import { selectAlertCountsByRuleType } from '@/lib/alertSelectors'
import { AlertPayload } from '@/types'

function makeAlert(timestamp: number, rule_triggered: AlertPayload['rule_triggered']): AlertPayload {
  return {
    label: 'Fixture',
    contract_id: 'contract-fixture',
    network: 'testnet',
    rule_triggered,
    transaction_hash: `tx-${timestamp}`,
    timestamp,
    horizon_link: 'https://horizon-testnet.stellar.org/transactions/tx',
  }
}

describe('isDashboardRangePreset', () => {
  it('accepts every documented range option', () => {
    for (const opt of RANGE_OPTIONS) {
      expect(isDashboardRangePreset(opt)).toBe(true)
    }
  })

  it('rejects unknown or missing values', () => {
    expect(isDashboardRangePreset('yesterday')).toBe(false)
    expect(isDashboardRangePreset(null)).toBe(false)
    expect(isDashboardRangePreset('')).toBe(false)
  })
})

describe('filterByDashboardRange — multi-day fixture', () => {
  const now = Date.now()
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const alerts: AlertPayload[] = [
    makeAlert(startOfToday + 1000, 'AnyTransaction'), // today
    makeAlert(now - 2 * 24 * 60 * 60 * 1000, 'LargeTransfer'), // 2 days ago (within 7d)
    makeAlert(now - 10 * 24 * 60 * 60 * 1000, 'HighFee'), // 10 days ago (within 30d, not 7d)
    makeAlert(now - 45 * 24 * 60 * 60 * 1000, 'FunctionCalled'), // 45 days ago (only in 'all')
  ]

  it("'today' matches storage.ts's local-midnight semantics, not a rolling 24h window", () => {
    const result = filterByDashboardRange(alerts, 'today')
    expect(result).toHaveLength(1)
    expect(result[0].rule_triggered).toBe('AnyTransaction')
  })

  it("'7d' includes today and the 2-day-old alert but not the 10- or 45-day-old ones", () => {
    const result = filterByDashboardRange(alerts, '7d')
    expect(result.map((a) => a.rule_triggered).sort()).toEqual(['AnyTransaction', 'LargeTransfer'])
  })

  it("'30d' additionally includes the 10-day-old alert", () => {
    const result = filterByDashboardRange(alerts, '30d')
    expect(result.map((a) => a.rule_triggered).sort()).toEqual(['AnyTransaction', 'HighFee', 'LargeTransfer'])
  })

  it("'all' returns every alert regardless of age", () => {
    const result = filterByDashboardRange(alerts, 'all')
    expect(result).toHaveLength(4)
  })

  it('switching ranges changes the per-rule-type breakdown used by the dashboard chart', () => {
    const sevenDayCounts = selectAlertCountsByRuleType(filterByDashboardRange(alerts, '7d'))
    const allCounts = selectAlertCountsByRuleType(filterByDashboardRange(alerts, 'all'))
    expect(sevenDayCounts.FunctionCalled).toBeUndefined()
    expect(allCounts.FunctionCalled).toBe(1)
  })
})
