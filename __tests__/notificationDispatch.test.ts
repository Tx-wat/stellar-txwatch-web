import { describe, it, expect } from 'vitest'
import { shouldNotifyForPayload } from '@/hooks/useAlertsWebSocket'
import type { AlertPayload } from '@/types'

const base: AlertPayload = {
  label: 'Demo',
  contract_id: 'C1',
  network: 'testnet',
  rule_triggered: 'LargeTransfer',
  transaction_hash: 'abc',
  timestamp: Date.now(),
  horizon_link: 'https://example.com',
}

describe('shouldNotifyForPayload', () => {
  it('gates alert-fired events by per-event toggle', () => {
    expect(shouldNotifyForPayload(base, true, { alertFired: true, deliveryFailed: false })).toBe(true)
    expect(shouldNotifyForPayload(base, true, { alertFired: false, deliveryFailed: false })).toBe(false)
  })

  it('gates delivery-failed events by per-event toggle', () => {
    const failed = { ...base, delivery_status: 'failed' as const }
    expect(shouldNotifyForPayload(failed, true, { alertFired: false, deliveryFailed: true })).toBe(true)
    expect(shouldNotifyForPayload(failed, true, { alertFired: true, deliveryFailed: false })).toBe(false)
  })

  it('respects master push disabled and preserves legacy default when no event config', () => {
    expect(shouldNotifyForPayload(base, false, { alertFired: true, deliveryFailed: true })).toBe(false)
    expect(shouldNotifyForPayload(base, true, undefined)).toBe(true)
  })
})
