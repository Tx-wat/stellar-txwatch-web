import type { AlertPayload, WatchedContract } from '@/types'

/** A syntactically valid Soroban contract id (the testnet native-XLM SAC). */
export const CONTRACT_ID = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC'

/** `truncateId(CONTRACT_ID, 12)`: the form the detail header shows. */
export const CONTRACT_ID_TRUNCATED = 'CDLZFC3SYJYD...QQVU2HHGCYSC'

export function makeContract(overrides: Partial<WatchedContract> = {}): WatchedContract {
  return {
    id: 'contract-1',
    label: 'Production DEX',
    contract_id: CONTRACT_ID,
    network: 'testnet',
    rules: [{ type: 'AnyTransaction' }],
    webhook_url: 'https://example.com/webhook',
    created_at: Date.UTC(2026, 0, 15, 9, 30),
    updated_at: Date.UTC(2026, 0, 15, 9, 30),
    ...overrides,
  }
}

export function makeAlert(overrides: Partial<AlertPayload> = {}): AlertPayload {
  return {
    label: 'Production DEX',
    contract_id: CONTRACT_ID,
    network: 'testnet',
    rule_triggered: 'AnyTransaction',
    transaction_hash: 'a'.repeat(64),
    timestamp: Date.UTC(2026, 2, 1, 12, 0),
    horizon_link: `https://horizon-testnet.stellar.org/transactions/${'a'.repeat(64)}`,
    ...overrides,
  }
}
