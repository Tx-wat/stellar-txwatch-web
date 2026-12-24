import { describe, it, expect } from 'vitest'
import type { WatchedContract } from '@/types'
import {
  matchesContractStatusFilter,
  parseContractStatusFilter,
  selectContractStatusCounts,
} from '../contractStatus'

function contract(overrides: Partial<WatchedContract> = {}): WatchedContract {
  return {
    id: 'c',
    label: 'Fixture',
    contract_id: 'CFIXTURE',
    network: 'testnet',
    rules: [],
    webhook_url: 'https://example.com/hook',
    created_at: 0,
    updated_at: 0,
    instanceLiveUntilLedgerSeq: 100,
    enabled: true,
    ...overrides,
  } as WatchedContract
}

const FIXTURE: WatchedContract[] = [
  contract({ id: 'ok' }),
  contract({ id: 'unverified', instanceLiveUntilLedgerSeq: undefined }),
  contract({ id: 'paused', enabled: false }),
  contract({ id: 'nohook', webhook_url: '   ' }),
]

describe('selectContractStatusCounts', () => {
  it('counts each bucket from the fixture fleet', () => {
    expect(selectContractStatusCounts(FIXTURE)).toEqual({ unverified: 1, paused: 1, noWebhook: 1 })
  })

  it('returns all zeros for a fully healthy fleet', () => {
    expect(selectContractStatusCounts([contract()])).toEqual({ unverified: 0, paused: 0, noWebhook: 0 })
  })
})

describe('matchesContractStatusFilter', () => {
  it('selects only the matching contracts per bucket', () => {
    const ids = (f: Parameters<typeof matchesContractStatusFilter>[1]) =>
      FIXTURE.filter((c) => matchesContractStatusFilter(c, f)).map((c) => c.id)
    expect(ids('unverified')).toEqual(['unverified'])
    expect(ids('paused')).toEqual(['paused'])
    expect(ids('no-webhook')).toEqual(['nohook'])
  })
})

describe('parseContractStatusFilter', () => {
  it('accepts known values and rejects everything else', () => {
    expect(parseContractStatusFilter('paused')).toBe('paused')
    expect(parseContractStatusFilter('alerts')).toBeNull()
    expect(parseContractStatusFilter(null)).toBeNull()
  })
})
