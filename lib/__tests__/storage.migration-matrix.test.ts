/**
 * @vitest-environment jsdom
 *
 * Storage migration matrix (#804).
 *
 * Each row represents a legacy schema boundary and is migrated through the
 * real migration chain to the current schema. Adding a future migration means
 * adding one matrix entry and (if needed) a new fixture.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { WatchedContractSchema } from '../schemas'
import {
  CURRENT_STORAGE_VERSION,
  migrateStorage,
  migrateToV2,
  migrateToV3,
  migrateToV4,
  deriveAlertId,
} from '../storage'
import { STORAGE_KEYS } from '../storageKeys'

const CONTRACTS_KEY = STORAGE_KEYS.CONTRACTS
const SETTINGS_KEY = STORAGE_KEYS.SETTINGS
const ALERTS_KEY = STORAGE_KEYS.ALERTS
const VERSION_KEY = STORAGE_KEYS.STORAGE_VERSION

type MigrationRow = {
  name: string
  fromVersion: number
  seed: () => void
  assert: () => void
}

const legacyV1Contracts = [
  {
    id: 'c-v1',
    label: 'Legacy v1',
    contract_id: 'C'.repeat(56),
    network: 'mainnet',
    rules: [
      { type: 'LargeTransfer', threshold_xlm: 500 },
      { type: 'FunctionCalled', function_name: 'transfer' },
    ],
    webhook_url: 'https://example.com/hook',
    created_at: 1000,
    updated_at: 1000,
    // no enabled field (v1), no notes normalization concerns
  },
]

const v2ContractsWithBadNotes = [
  {
    id: 'c-v2',
    label: 'Legacy v2',
    contract_id: 'D'.repeat(56),
    network: 'testnet',
    rules: [{ type: 'LargeTransfer', threshold_xlm: 10, asset: 'XLM', threshold: 10 }],
    webhook_url: 'https://example.com/hook',
    created_at: 2000,
    updated_at: 2000,
    enabled: true,
    notes: '   ', // should be dropped by v3
  },
]

const currentShapeContracts = [
  {
    id: 'c-v3',
    label: 'Current',
    contract_id: 'E'.repeat(56),
    network: 'futurenet',
    rules: [{ type: 'LargeTransfer', threshold_xlm: 1, asset: 'XLM', threshold: 1 }],
    webhook_url: 'https://example.com/hook',
    created_at: 3000,
    updated_at: 3000,
    enabled: true,
    notes: 'ok',
  },
]

const legacyAlertsWithoutIds = [
  {
    label: 'Legacy alert',
    contract_id: 'E'.repeat(56),
    network: 'testnet',
    rule_triggered: 'AnyTransaction',
    transaction_hash: 'tx-legacy-1',
    timestamp: 4000,
    horizon_link: 'https://horizon-testnet.stellar.org/transactions/tx-legacy-1',
    // no id (pre-#748)
  },
]

const MIGRATIONS: Record<number, () => void> = {
  2: migrateToV2,
  3: migrateToV3,
  4: migrateToV4,
}

function runChain(fromVersion: number): void {
  localStorage.setItem(VERSION_KEY, String(fromVersion))
  migrateStorage(MIGRATIONS, CURRENT_STORAGE_VERSION)
}

const rows: MigrationRow[] = [
  {
    name: 'v1 -> current (applies v2 + v3)',
    fromVersion: 1,
    seed: () => {
      localStorage.setItem(CONTRACTS_KEY, JSON.stringify(legacyV1Contracts))
      localStorage.removeItem(SETTINGS_KEY)
    },
    assert: () => {
      const raw = JSON.parse(localStorage.getItem(CONTRACTS_KEY) ?? '[]')
      expect(raw).toHaveLength(1)
      const c = raw[0]
      // v2: LargeTransfer normalized to token-denominated shape
      expect(c.rules[0]).toMatchObject({
        type: 'LargeTransfer',
        threshold_xlm: 500,
        asset: 'XLM',
        threshold: 500,
      })
      // untouched rule preserved
      expect(c.rules[1]).toMatchObject({ type: 'FunctionCalled', function_name: 'transfer' })
      // v2: settings seeded
      expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')).toMatchObject({
        explorer: 'stellar-expert',
      })
      // final shape matches current schema
      expect(WatchedContractSchema.safeParse(c).success).toBe(true)
    },
  },
  {
    name: 'v2 -> current (applies v3 only)',
    fromVersion: 2,
    seed: () => {
      localStorage.setItem(CONTRACTS_KEY, JSON.stringify(v2ContractsWithBadNotes))
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ explorer: 'stellarchain' }))
    },
    assert: () => {
      const raw = JSON.parse(localStorage.getItem(CONTRACTS_KEY) ?? '[]')
      expect(raw).toHaveLength(1)
      const c = raw[0]
      // v3: blank notes dropped
      expect(c.notes).toBeUndefined()
      // v2 must not overwrite existing settings
      expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')).toMatchObject({
        explorer: 'stellarchain',
      })
      expect(WatchedContractSchema.safeParse(c).success).toBe(true)
    },
  },
  {
    name: 'v3 -> current (applies v4 only)',
    fromVersion: 3,
    seed: () => {
      localStorage.setItem(CONTRACTS_KEY, JSON.stringify(currentShapeContracts))
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ explorer: 'stellar-expert' }))
      localStorage.setItem(ALERTS_KEY, JSON.stringify(legacyAlertsWithoutIds))
    },
    assert: () => {
      const raw = JSON.parse(localStorage.getItem(CONTRACTS_KEY) ?? '[]')
      expect(raw).toEqual(currentShapeContracts)
      expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')).toMatchObject({
        explorer: 'stellar-expert',
      })
      for (const c of raw) {
        expect(WatchedContractSchema.safeParse(c).success).toBe(true)
      }
      // v4: legacy alerts without an id get one backfilled (#748)
      const alerts = JSON.parse(localStorage.getItem(ALERTS_KEY) ?? '[]')
      expect(alerts).toHaveLength(1)
      expect(alerts[0].id).toBe(
        deriveAlertId({
          contract_id: legacyAlertsWithoutIds[0].contract_id,
          transaction_hash: legacyAlertsWithoutIds[0].transaction_hash,
          rule_triggered: legacyAlertsWithoutIds[0].rule_triggered,
        })
      )
    },
  },
]

describe('storage migration matrix (#804)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it.each(rows)('$name', ({ fromVersion, seed, assert }) => {
    seed()
    runChain(fromVersion)

    assert()
    expect(localStorage.getItem(VERSION_KEY)).toBe(String(CURRENT_STORAGE_VERSION))
  })

  it.each(rows)('$name is idempotent on rerun', ({ fromVersion, seed, assert }) => {
    seed()
    runChain(fromVersion)
    const afterFirst = localStorage.getItem(CONTRACTS_KEY)
    const settingsAfterFirst = localStorage.getItem(SETTINGS_KEY)

    // rerun as if already current
    runChain(CURRENT_STORAGE_VERSION)
    expect(localStorage.getItem(CONTRACTS_KEY)).toBe(afterFirst)
    expect(localStorage.getItem(SETTINGS_KEY)).toBe(settingsAfterFirst)
    expect(localStorage.getItem(VERSION_KEY)).toBe(String(CURRENT_STORAGE_VERSION))

    // also rerun by forcing the full chain again to catch non-idempotent steps
    localStorage.setItem(VERSION_KEY, String(fromVersion))
    migrateStorage(MIGRATIONS, CURRENT_STORAGE_VERSION)
    expect(localStorage.getItem(CONTRACTS_KEY)).toBe(afterFirst)
    expect(localStorage.getItem(SETTINGS_KEY)).toBe(settingsAfterFirst)

    assert()
  })

  it('documents the extension pattern for future migrations', () => {
    // Future migration checklist:
    // 1. Add migrateToV5() in lib/storage.ts
    // 2. Bump CURRENT_STORAGE_VERSION
    // 3. Add MIGRATIONS[5] = migrateToV5 in this file
    // 4. Add a new row with a v4-shaped legacy fixture and v5 assertions
    expect(Object.keys(MIGRATIONS).map(Number).sort((a, b) => a - b)).toEqual([2, 3, 4])
    expect(CURRENT_STORAGE_VERSION).toBe(4)
  })
})
