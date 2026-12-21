/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { STORAGE_KEYS } from '../storageKeys'
import {
  BUNDLE_VERSION,
  buildShareBundle,
  exportShareBundleAsBlob,
  importShareBundle,
  parseShareBundle,
} from '../exportStorage'

const CONTRACTS = [
  {
    id: 'c1',
    label: 'One',
    contract_id: 'C'.repeat(56),
    network: 'mainnet',
    rules: [{ type: 'LargeTransfer', threshold_xlm: 10 }],
    webhook_url: 'https://example.com/hook-1',
    webhook_secret: 'SECRET_ONE',
    created_at: 1,
    updated_at: 1,
    enabled: true,
    notes: 'note 1',
  },
  {
    id: 'c2',
    label: 'Two',
    contract_id: 'D'.repeat(56),
    network: 'testnet',
    rules: [{ type: 'FunctionCalled', function_name: 'transfer' }],
    webhook_url: 'https://example.com/hook-2',
    webhook_secret: 'SECRET_TWO',
    created_at: 2,
    updated_at: 2,
    enabled: true,
  },
]

describe('share bundle (#811)', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem(STORAGE_KEYS.CONTRACTS, JSON.stringify(CONTRACTS))
    localStorage.setItem(
      STORAGE_KEYS.SETTINGS,
      JSON.stringify({ explorer: 'stellar-expert', soundNotification: true, webhook_secret: 'SHOULD_NOT_LEAK' })
    )
  })

  it('exports selected contracts/rules/settings without secrets and with versioned envelope', async () => {
    const bundle = buildShareBundle(['c1'])
    expect(bundle.kind).toBe('txwatch-share-bundle')
    expect(bundle.version).toBe(BUNDLE_VERSION)
    expect(bundle.contracts).toHaveLength(1)
    expect(bundle.contracts[0].id).toBe('c1')
    expect(bundle.contracts[0].rules).toEqual(CONTRACTS[0].rules)
    expect(bundle.settings).toEqual({ explorer: 'stellar-expert', soundNotification: true })

    const json = JSON.stringify(bundle)
    expect(json).not.toContain('SECRET_ONE')
    expect(json).not.toContain('SECRET_TWO')
    expect(json).not.toContain('webhook_secret')

    const blob = exportShareBundleAsBlob(['c1'])
    const text = await blob.text()
    expect(text).not.toContain('webhook_secret')
    const parsed = parseShareBundle(text)
    expect(parsed.version).toBe(BUNDLE_VERSION)
  })

  it('round-trips content equality minus secrets and reconciles duplicates', () => {
    const bundle = buildShareBundle(['c1', 'c2'])
    const json = JSON.stringify(bundle)

    // import into fresh storage
    localStorage.clear()
    localStorage.setItem(STORAGE_KEYS.CONTRACTS, JSON.stringify([]))
    const report = importShareBundle(parseShareBundle(json))

    expect(report.imported).toBe(2)
    expect(report.skipped).toBe(0)
    expect(report.invalid).toBe(0)
    expect(report.rows.map((r) => r.status)).toEqual(['imported', 'imported'])

    const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.CONTRACTS) ?? '[]')
    expect(stored).toHaveLength(2)
    // content equality minus secrets
    expect(stored[0]).toMatchObject({
      id: 'c1',
      label: 'One',
      contract_id: CONTRACTS[0].contract_id,
      network: 'mainnet',
      rules: CONTRACTS[0].rules,
      webhook_url: CONTRACTS[0].webhook_url,
      notes: 'note 1',
    })
    expect(stored[0].webhook_secret).toBeUndefined()
    expect(stored[1].webhook_secret).toBeUndefined()

    // duplicate reconciliation
    const report2 = importShareBundle(parseShareBundle(json))
    expect(report2.imported).toBe(0)
    expect(report2.skipped).toBe(2)
    expect(report2.rows.every((r) => r.status === 'skipped-existing')).toBe(true)
    const storedAfter = JSON.parse(localStorage.getItem(STORAGE_KEYS.CONTRACTS) ?? '[]')
    expect(storedAfter).toHaveLength(2)
  })

  it('validates envelope schema version/kind', () => {
    expect(() => parseShareBundle(JSON.stringify({ kind: 'wrong', version: 1, contracts: [] }))).toThrow()
    expect(() => parseShareBundle(JSON.stringify({ kind: 'txwatch-share-bundle', version: 999, contracts: [] }))).toThrow()
    expect(() => parseShareBundle('not json')).toThrow()
  })
})
