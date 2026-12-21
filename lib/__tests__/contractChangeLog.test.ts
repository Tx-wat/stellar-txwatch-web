import { describe, it, expect } from 'vitest'
import { appendChange, buildTimeline, tabForChange, CHANGE_LOG_CAP, type ContractChange } from '@/lib/contractChangeLog'
import type { AlertPayload } from '@/types'

const change = (id: string, contract_id: string, timestamp: number, kind: ContractChange['kind'] = 'rules'): ContractChange => ({
  id, contract_id, kind, summary: id, timestamp,
})

const alert = (contract_id: string, timestamp: number): AlertPayload => ({
  label: 'L', contract_id, network: 'testnet', rule_triggered: 'large_transfer',
  transaction_hash: `h${timestamp}`, timestamp, horizon_link: 'https://example.test',
})

describe('contractChangeLog', () => {
  it('merges alerts and changes newest first for one contract only', () => {
    const alerts = [alert('C1', 100), alert('C2', 300), alert('C1', 400)]
    const changes = [change('a', 'C1', 200), change('b', 'C2', 350), change('c', 'C1', 500, 'webhook')]
    const timeline = buildTimeline(alerts, changes, 'C1')
    expect(timeline.map((e) => e.timestamp)).toEqual([500, 400, 200, 100])
    expect(timeline.map((e) => e.type)).toEqual(['change', 'alert', 'change', 'alert'])
  })

  it('deep-links each row to the matching tab', () => {
    const timeline = buildTimeline([alert('C1', 1)], [change('a', 'C1', 2, 'rules'), change('b', 'C1', 3, 'metadata')], 'C1')
    expect(timeline.map((e) => e.tab)).toEqual(['overview', 'rules', 'webhooks'])
    expect(tabForChange('webhook')).toBe('overview')
  })

  it('prunes a contract to the cap and keeps other contracts intact', () => {
    let log: ContractChange[] = [change('other', 'C2', 1)]
    for (let i = 0; i < CHANGE_LOG_CAP + 5; i++) {
      log = appendChange(log, change(`c${i}`, 'C1', i + 10))
    }
    const own = log.filter((e) => e.contract_id === 'C1')
    expect(own).toHaveLength(CHANGE_LOG_CAP)
    expect(own[0].timestamp).toBe(CHANGE_LOG_CAP + 4 + 10)
    expect(log.some((e) => e.id === 'other')).toBe(true)
  })
})
