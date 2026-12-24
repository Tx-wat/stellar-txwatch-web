import { describe, it, expect } from 'vitest'
import { buildAlertCsv, buildAlertCsvFilename, escapeCsvCell } from '@/lib/alertCsv'
import type { AlertPayload } from '@/types'

const baseAlert: AlertPayload = {
  label: 'My Contract',
  contract_id: 'CABC',
  network: 'testnet',
  rule_triggered: 'LargeTransfer',
  rule_name: 'Big moves',
  transaction_hash: 'abc123',
  function_name: 'transfer',
  amount: 42,
  timestamp: Date.UTC(2026, 11, 17, 12, 0, 0),
  horizon_link: 'https://horizon.stellar.org/transactions/abc123',
  delivery_status: 'delivered',
  delivery_retry_count: 1,
  delivery_last_attempt: Date.UTC(2026, 11, 17, 12, 0, 5),
  delivery_ms: 1500,
}

describe('alertCsv shared builder', () => {
  it('builds CSV with selected columns in stable order', () => {
    const csv = buildAlertCsv([baseAlert], { contractMap: { CABC: { label: 'Vault' } as any } }, ['time', 'contract', 'rule_name', 'tx_hash'])
    const lines = csv.split('\n')
    expect(lines[0]).toBe('"Time","Contract","Rule Name","Tx Hash"')
    expect(lines[1]).toContain('"Vault"')
    expect(lines[1]).toContain('"Big moves"')
    expect(lines[1]).toContain('"abc123"')
    // not selected
    expect(lines[0]).not.toContain('Network')
  })

  it('escapes quotes and neutralizes formula injection', () => {
    expect(escapeCsvCell('hello "world"')).toBe('"hello ""world"""')
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("\"'=SUM(A1:A2)\"")
    expect(escapeCsvCell('+1')).toBe("\"'+1\"")
    expect(escapeCsvCell('-1')).toBe("\"'-1\"")
    expect(escapeCsvCell('@foo')).toBe("\"'@foo\"")
  })

  it('buildAlertCsv applies escaping to values', () => {
    const csv = buildAlertCsv([{ ...baseAlert, rule_name: '=HYPERLINK("x")' } as any], {}, ['rule_name'])
    expect(csv).toContain("\"'=HYPERLINK(\"\"x\"\")\"")
  })

  it('builds filenames embedding network/contract/range filters', () => {
    expect(buildAlertCsvFilename({ network: 'testnet', dateFrom: '2026-12-17', dateTo: '2026-12-17' }))
      .toBe('txwatch-alerts-testnet-2026-12-17.csv')
    expect(buildAlertCsvFilename({ network: 'mainnet', contractLabel: 'My Vault', dateFrom: '2026-01-01', dateTo: '2026-01-31' }))
      .toBe('txwatch-alerts-mainnet-my-vault-2026-01-01_to_2026-01-31.csv')
    expect(buildAlertCsvFilename({ network: 'all' })).toMatch(/^txwatch-alerts-\d{4}-\d{2}-\d{2}\.csv$/)
  })
})

describe('alertCsv column selection', () => {
  it('resolves persisted column ids and falls back safely', async () => {
    const { resolveAlertCsvColumns, DEFAULT_ALERT_CSV_COLUMN_IDS } = await import('@/lib/alertCsv')
    expect(resolveAlertCsvColumns(['tx_hash', 'rule_name']).map((c) => c.id)).toEqual(['tx_hash', 'rule_name'])
    expect(resolveAlertCsvColumns(['bogus']).map((c) => c.id)).toEqual(DEFAULT_ALERT_CSV_COLUMN_IDS)
    expect(resolveAlertCsvColumns([]).map((c) => c.id)).toEqual(DEFAULT_ALERT_CSV_COLUMN_IDS)
  })

  it('uses a stable storage key for persisted selection', async () => {
    const { STORAGE_KEYS } = await import('@/lib/storageKeys')
    expect(STORAGE_KEYS.ALERTS_CSV_COLUMNS).toBe('txwatch_alerts_csv_columns')
  })
})
