import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  cancelSnooze,
  cleanupSnoozes,
  formatSnoozeRemaining,
  getSnooze,
  isAlertSnoozed,
  ruleSnoozeKey,
  snoozeRule,
} from '@/lib/snoozeStore'
import type { AlertRule } from '@/types'

const rule: AlertRule = { type: 'LargeTransfer', threshold_xlm: 1000, name: 'Whales' }
const contractId = 'CABC123'

describe('snoozeStore', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('persists a snooze across reload (localStorage) and suppresses matching feed entries', () => {
    const now = 1_000_000
    snoozeRule(contractId, rule, 60_000, now)

    // "reload": read from storage with a fresh now
    const active = getSnooze(contractId, ruleSnoozeKey(rule), now + 1000)
    expect(active).not.toBeNull()
    expect(active?.until).toBe(now + 60_000)

    expect(
      isAlertSnoozed(
        { contract_id: contractId, rule_triggered: 'LargeTransfer', rule_name: 'Whales' },
        now + 1000,
      ),
    ).toBe(true)

    // non-matching rule name is not suppressed
    expect(
      isAlertSnoozed(
        { contract_id: contractId, rule_triggered: 'LargeTransfer', rule_name: 'Other' },
        now + 1000,
      ),
    ).toBe(false)
  })

  it('countdown formatting and expiry restore', () => {
    const now = 1_000_000
    snoozeRule(contractId, rule, 90_000, now)
    expect(formatSnoozeRemaining(now + 90_000, now)).toBe('1m 30s')
    expect(formatSnoozeRemaining(now + 5_000, now)).toBe('5s')

    // expired -> not active, feed restores
    expect(getSnooze(contractId, ruleSnoozeKey(rule), now + 90_001)).toBeNull()
    expect(
      isAlertSnoozed(
        { contract_id: contractId, rule_triggered: 'LargeTransfer', rule_name: 'Whales' },
        now + 90_001,
      ),
    ).toBe(false)
  })

  it('cancel restores immediately', () => {
    const now = 1_000_000
    snoozeRule(contractId, rule, 60_000, now)
    expect(getSnooze(contractId, ruleSnoozeKey(rule), now + 1000)).not.toBeNull()
    cancelSnooze(contractId, ruleSnoozeKey(rule))
    expect(getSnooze(contractId, ruleSnoozeKey(rule), now + 1000)).toBeNull()
  })

  it('maintenance cleanup removes expired and orphaned snooze entries', () => {
    const now = 1_000_000
    snoozeRule(contractId, rule, 60_000, now) // will expire
    const otherRule: AlertRule = { type: 'AnyTransaction' }
    snoozeRule('CORPHAN', otherRule, 60_000, now) // orphan contract
    snoozeRule('CVALID', { type: 'TransactionFailed' }, 120_000, now) // stays

    const res = cleanupSnoozes(new Set(['CVALID']), now + 61_000)
    expect(res.expired).toBe(1)
    expect(res.orphaned).toBe(1)
    expect(getSnooze('CVALID', ruleSnoozeKey({ type: 'TransactionFailed' }), now + 61_000)).not.toBeNull()
  })
})
