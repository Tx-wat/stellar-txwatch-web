/** Soroban closes a ledger roughly every 5 seconds. */
export const SECONDS_PER_LEDGER = 5

/** Show the warning when the instance has this many ledgers (or fewer) left (#593). */
export const EXPIRY_WARNING_LEDGERS = 100_000

export const CONTRACT_TTL_DOCS_URL =
  'https://developers.stellar.org/docs/build/guides/archival/extending-contract-ttl'

/** Ledgers left before the instance expires; negative once expired. */
export function ledgersUntilExpiry(liveUntilLedgerSeq: number, currentLedger: number): number {
  return liveUntilLedgerSeq - currentLedger
}

/** True when the instance expires within EXPIRY_WARNING_LEDGERS, including when already expired. */
export function isNearExpiry(liveUntilLedgerSeq: number, currentLedger: number): boolean {
  return ledgersUntilExpiry(liveUntilLedgerSeq, currentLedger) <= EXPIRY_WARNING_LEDGERS
}

export function estimateExpiryDate(
  liveUntilLedgerSeq: number,
  currentLedger: number,
  now: number = Date.now()
): Date {
  return new Date(now + ledgersUntilExpiry(liveUntilLedgerSeq, currentLedger) * SECONDS_PER_LEDGER * 1000)
}

/**
 * Placeholder tokens used in the renewal snippet (#784).
 *
 * - `{{CONTRACT_ID}}` — the contract's id (e.g. `C...`), resolved from the banner context.
 * - `{{NETWORK}}` — the Stellar network name (`testnet`, `mainnet`, `futurenet`, ...).
 * - `{{REMAINING_LEDGERS}}` — ledgers left before the instance expires (may be negative once expired).
 *
 * The snippet intentionally contains no secret material: it only references the contract id
 * and network, which are public values. Signing keys must be supplied by the operator's own
 * environment (e.g. `$STELLAR_SECRET_KEY`) and are never embedded here.
 */
export const RENEWAL_SNIPPET_PLACEHOLDERS = {
  contractId: '{{CONTRACT_ID}}',
  network: '{{NETWORK}}',
  remainingLedgers: '{{REMAINING_LEDGERS}}',
} as const

export interface RenewalSnippetInput {
  contractId: string
  network: string
  remainingLedgers: number
}

/**
 * Build a ready-to-run renewal snippet for the contract expiry banner (#784).
 *
 * The returned command is a Stellar CLI template that extends the contract instance TTL.
 * Placeholders are resolved from the supplied contract id, network, and remaining-ledger
 * estimate; no secret material is included — the operator supplies their own signing key
 * via the `STELLAR_SECRET_KEY` environment variable.
 */
export function buildRenewalSnippet({
  contractId,
  network,
  remainingLedgers,
}: RenewalSnippetInput): string {
  const resolvedContractId = contractId.trim() || RENEWAL_SNIPPET_PLACEHOLDERS.contractId
  const resolvedNetwork = network.trim() || RENEWAL_SNIPPET_PLACEHOLDERS.network
  const resolvedRemaining = Number.isFinite(remainingLedgers)
    ? String(Math.trunc(remainingLedgers))
    : RENEWAL_SNIPPET_PLACEHOLDERS.remainingLedgers

  return [
    `# Renew contract instance TTL (${resolvedRemaining} ledgers remaining)`,
    `# Network: ${resolvedNetwork}`,
    `# Contract: ${resolvedContractId}`,
    `# Signing key is read from $STELLAR_SECRET_KEY — never paste secrets into this command.`,
    `stellar contract extend \\`,
    `  --id ${resolvedContractId} \\`,
    `  --network ${resolvedNetwork} \\`,
    `  --source-account $STELLAR_SECRET_KEY \\`,
    `  --ledgers-to-extend ${EXPIRY_WARNING_LEDGERS}`,
  ].join('\n')
}