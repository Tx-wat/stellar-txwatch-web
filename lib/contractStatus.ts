import type { WatchedContract } from '@/types'

/**
 * Registration-completeness selectors shared by the dashboard status strip and
 * the contracts list. Everything is derived from stored contract fields.
 *
 * - unverified: no on-chain instance liveness was ever recorded
 *   (`instanceLiveUntilLedgerSeq` absent). The schema has no explicit
 *   "verified" flag, so this is the closest stored signal.
 * - paused: `enabled === false` (the schema defaults `enabled` to true).
 * - no-webhook: `webhook_url` is empty or whitespace.
 */
export const CONTRACT_STATUS_FILTERS = ['unverified', 'paused', 'no-webhook'] as const
export type ContractStatusFilter = (typeof CONTRACT_STATUS_FILTERS)[number]

export interface ContractStatusCounts {
  unverified: number
  paused: number
  noWebhook: number
}

export function isContractUnverified(contract: WatchedContract): boolean {
  return contract.instanceLiveUntilLedgerSeq === undefined
}

export function isContractPaused(contract: WatchedContract): boolean {
  return contract.enabled === false
}

export function hasNoWebhook(contract: WatchedContract): boolean {
  return !contract.webhook_url?.trim()
}

export function matchesContractStatusFilter(
  contract: WatchedContract,
  filter: ContractStatusFilter
): boolean {
  switch (filter) {
    case 'unverified':
      return isContractUnverified(contract)
    case 'paused':
      return isContractPaused(contract)
    case 'no-webhook':
      return hasNoWebhook(contract)
  }
}

export function parseContractStatusFilter(raw: string | null | undefined): ContractStatusFilter | null {
  return (CONTRACT_STATUS_FILTERS as readonly string[]).includes(raw ?? '')
    ? (raw as ContractStatusFilter)
    : null
}

export function selectContractStatusCounts(contracts: WatchedContract[]): ContractStatusCounts {
  const counts: ContractStatusCounts = { unverified: 0, paused: 0, noWebhook: 0 }
  for (const contract of contracts) {
    if (isContractUnverified(contract)) counts.unverified += 1
    if (isContractPaused(contract)) counts.paused += 1
    if (hasNoWebhook(contract)) counts.noWebhook += 1
  }
  return counts
}
