'use client'

import { useState } from 'react'
import {
  CONTRACT_TTL_DOCS_URL,
  EXPIRY_WARNING_LEDGERS,
  isNearExpiry,
  ledgersUntilExpiry,
} from '@/lib/contractExpiry'

interface ContractExpiryBannerProps {
  liveUntilLedgerSeq: number | null
  currentLedger: number | null
  /** Contract id used to build the detail link and renewal snippet. */
  contractId?: string | null
  /** Network name (e.g. "testnet", "mainnet") used in the renewal snippet. */
  network?: string | null
}

/**
 * Builds a ready-to-run renewal snippet referencing the contract id and network.
 * Contains no secret material — only public identifiers and the remaining-ledger estimate.
 */
export function buildRenewalSnippet(contractId: string, network: string, remainingLedgers: number): string {
  const targetLedgers = Math.max(remainingLedgers, 0) + EXPIRY_WARNING_LEDGERS
  return [
    `# Renew contract instance TTL (network: ${network})`,
    `# Remaining ledgers before expiry: ${Math.max(remainingLedgers, 0).toLocaleString()}`,
    `# Suggested extension target: ${targetLedgers.toLocaleString()} ledgers`,
    `soroban contract extend \\`,
    `  --id ${contractId} \\`,
    `  --network ${network} \\`,
    `  --ledgers-to-extend ${targetLedgers}`,
  ].join('\n')
}

/** Warns when the contract instance is within EXPIRY_WARNING_LEDGERS of expiry (#593). */
export default function ContractExpiryBanner({
  liveUntilLedgerSeq,
  currentLedger,
  contractId,
  network,
}: ContractExpiryBannerProps) {
  const [copied, setCopied] = useState(false)

  if (liveUntilLedgerSeq === null || currentLedger === null) return null
  if (!isNearExpiry(liveUntilLedgerSeq, currentLedger)) return null

  const remaining = ledgersUntilExpiry(liveUntilLedgerSeq, currentLedger)
  const message =
    remaining <= 0
      ? 'This contract instance has expired and may be archived.'
      : `This contract instance expires in ${remaining.toLocaleString()} ledgers (under ${EXPIRY_WARNING_LEDGERS.toLocaleString()}).`

  const resolvedContractId = contractId ?? ''
  const resolvedNetwork = network ?? 'testnet'
  const snippet = buildRenewalSnippet(resolvedContractId, resolvedNetwork, remaining)
  const canAct = Boolean(resolvedContractId)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div role="alert" data-testid="expiry-warning-banner" className="rounded-xl border border-amber-800 bg-amber-900/20 p-4">
      <p className="text-sm font-medium text-amber-300">Contract expiring soon</p>
      <p className="mt-1 text-sm text-amber-400">
        {message} Extend its TTL to avoid archival.{' '}
        <a
          href={CONTRACT_TTL_DOCS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-amber-300"
        >
          Learn how to extend a contract&apos;s TTL
        </a>
      </p>
      {canAct && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <a
            href={`/contracts/${encodeURIComponent(resolvedContractId)}`}
            data-testid="expiry-banner-view-contract"
            className="rounded-md border border-amber-700 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-900/40"
          >
            View contract details
          </a>
          <button
            type="button"
            onClick={handleCopy}
            data-testid="expiry-banner-copy-snippet"
            className="rounded-md border border-amber-700 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-900/40"
          >
            {copied ? 'Copied renewal snippet' : 'Copy renewal snippet'}
          </button>
        </div>
      )}
    </div>
  )
}