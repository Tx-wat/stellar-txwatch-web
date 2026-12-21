import { describe, it, expect, beforeEach } from 'vitest'
import { runMaintenance } from '@/lib/storageMaintenance'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { MAX_ALERTS_PER_CONTRACT } from '@/lib/constants'

describe('runMaintenance', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('runs steps in documented order and reports per-step counts', () => {
    const now = Date.now()
    // Contracts fixture: one valid, one duplicate id (reconcile)
    localStorage.setItem(STORAGE_KEYS.CONTRACTS, JSON.stringify([
      { id: 'c1', label: 'A', contract_id: 'CVALID', network: 'testnet', rules: [], webhook_url: 'https://example.com', created_at: 1, updated_at: 1 },
      { id: 'c1', label: 'A dup', contract_id: 'CVALID', network: 'testnet', rules: [], webhook_url: 'https://example.com', created_at: 1, updated_at: 1 },
    ]))

    // Alerts fixture: one old (prune), some for orphan contract, one duplicate id
    const alerts: any[] = [
      { id: 'old', contract_id: 'CVALID', network: 'testnet', label: 'x', rule_triggered: 'AnyTransaction', transaction_hash: 'h1', timestamp: now - 1000 * 60 * 60 * 24 * 120, horizon_link: 'x' },
      { id: 'dup', contract_id: 'CVALID', network: 'testnet', label: 'x', rule_triggered: 'AnyTransaction', transaction_hash: 'h2', timestamp: now - 1000, horizon_link: 'x' },
      { id: 'dup', contract_id: 'CVALID', network: 'testnet', label: 'x', rule_triggered: 'AnyTransaction', transaction_hash: 'h2', timestamp: now - 1000, horizon_link: 'x' },
      { id: 'orphan', contract_id: 'CORPHAN', network: 'testnet', label: 'x', rule_triggered: 'AnyTransaction', transaction_hash: 'h3', timestamp: now - 1000, horizon_link: 'x' },
    ]
    // Add cap overflow for a single contract
    for (let i = 0; i < MAX_ALERTS_PER_CONTRACT + 2; i++) {
      alerts.push({ id: `cap-${i}`, contract_id: 'CVALID', network: 'testnet', label: 'x', rule_triggered: 'AnyTransaction', transaction_hash: `hc-${i}`, timestamp: now - i - 10, horizon_link: 'x' })
    }
    localStorage.setItem(STORAGE_KEYS.ALERTS, JSON.stringify(alerts))

    // Snoozes fixture: expired + orphaned (stored directly)
    localStorage.setItem(STORAGE_KEYS.SNOOZES, JSON.stringify({
      'CVALID::r1': { id: 'CVALID::r1', contractId: 'CVALID', ruleKey: 'r1', ruleType: 'AnyTransaction', ruleLabel: 'Any', createdAt: now - 10000, until: now - 1 },
      'CORPHAN::r2': { id: 'CORPHAN::r2', contractId: 'CORPHAN', ruleKey: 'r2', ruleType: 'AnyTransaction', ruleLabel: 'Any', createdAt: now - 10000, until: now + 10000 },
      'CVALID::r3': { id: 'CVALID::r3', contractId: 'CVALID', ruleKey: 'r3', ruleType: 'AnyTransaction', ruleLabel: 'Any', createdAt: now - 10000, until: now + 10000 },
    }))

    const report = runMaintenance(now)

    expect(report.steps.map((s) => s.step)).toEqual(['migrate', 'prune', 'reconcile', 'purge_orphans'])

    const prune = report.steps.find((s) => s.step === 'prune')!
    expect(prune.details.expiredAlerts).toBeGreaterThanOrEqual(1)
    expect(prune.details.cappedAlerts).toBeGreaterThanOrEqual(1)

    const reconcile = report.steps.find((s) => s.step === 'reconcile')!
    expect(reconcile.details.duplicateContracts).toBe(1)
    expect(reconcile.details.duplicateAlerts).toBeGreaterThanOrEqual(1)

    const orphans = report.steps.find((s) => s.step === 'purge_orphans')!
    expect(orphans.details.orphanAlerts).toBe(1)
    expect(orphans.details.expiredSnoozes).toBe(1)
    expect(orphans.details.orphanedSnoozes).toBe(1)

    const storedAlerts = JSON.parse(localStorage.getItem(STORAGE_KEYS.ALERTS) || '[]')
    expect(storedAlerts.some((a: any) => a.contract_id === 'CORPHAN')).toBe(false)
    expect(storedAlerts.every((a: any) => a.timestamp >= now - 1000 * 60 * 60 * 24 * 90)).toBe(true)
  })

  it('is idempotent on a second run', () => {
    const now = Date.now()
    localStorage.setItem(STORAGE_KEYS.CONTRACTS, JSON.stringify([
      { id: 'c1', label: 'A', contract_id: 'CVALID', network: 'testnet', rules: [], webhook_url: 'https://example.com', created_at: 1, updated_at: 1 },
    ]))
    localStorage.setItem(STORAGE_KEYS.ALERTS, JSON.stringify([
      { id: 'a1', contract_id: 'CVALID', network: 'testnet', label: 'x', rule_triggered: 'AnyTransaction', transaction_hash: 'h1', timestamp: now - 1000, horizon_link: 'x' },
    ]))

    const first = runMaintenance(now)
    const second = runMaintenance(now)

    expect(second.totalMutations).toBe(0)
    expect(second.steps.map((s) => s.mutations)).toEqual([0, 0, 0, 0])
    // first run may include migrate mutation; that's fine.
    expect(first.steps.map((s) => s.step)).toEqual(['migrate', 'prune', 'reconcile', 'purge_orphans'])
  })
})
