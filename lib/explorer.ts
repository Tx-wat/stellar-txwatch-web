import {
  DEFAULT_EXPLORER,
  HORIZON_URLS,
  STELLAR_EXPERT_BASE,
  STELLARCHAIN_BASE,
} from '@/lib/stellar'
import type { ExplorerId, Network } from '@/types'

/** Human-readable name used in link labels and menus. */
export function getExplorerName(explorer: ExplorerId = DEFAULT_EXPLORER): string {
  switch (explorer) {
    case 'stellarchain':
      return 'StellarChain'
    case 'horizon':
      return 'Horizon'
    default:
      return 'Stellar Expert'
  }
}

/** Kinds of entities that can be linked to on an explorer. */
export type ExplorerLinkKind = 'transaction' | 'contract' | 'account'

/** Core-provided links that can be used as a fallback when the preferred explorer lacks support. */
export interface ExplorerLinkFallback {
  horizon_link?: string | null
  explorer_link?: string | null
}

/** Input accepted by the shared explorer link builders. */
export interface ExplorerLinkInput {
  kind: ExplorerLinkKind
  network?: Network
  /** Transaction hash, contract id, or account id depending on `kind`. */
  id: string
  explorer?: ExplorerId
  fallback?: ExplorerLinkFallback
}

function networkSegment(network: Network): string {
  return network === 'mainnet' ? 'public' : network
}

/**
 * Builds a link for the given kind/network/id on the selected explorer.
 * Returns `null` when the chosen explorer has no URL pattern for that kind
 * (currently Horizon only supports transactions).
 */
export function buildExplorerLink(
  kind: ExplorerLinkKind,
  id: string,
  explorer: ExplorerId = DEFAULT_EXPLORER,
  network: Network = 'mainnet'
): string | null {
  if (!id) return null
  const segment = networkSegment(network)

  switch (kind) {
    case 'transaction':
      switch (explorer) {
        case 'stellarchain':
          return `${STELLARCHAIN_BASE}/${segment}/tx/${id}`
        case 'horizon':
          return `${HORIZON_URLS[network]}/transactions/${id}`
        default:
          return `${STELLAR_EXPERT_BASE}/${segment}/tx/${id}`
      }
    case 'contract':
      switch (explorer) {
        case 'stellarchain':
          return `${STELLARCHAIN_BASE}/${segment}/contract/${id}`
        case 'horizon':
          // Horizon has no contract explorer surface.
          return null
        default:
          return `${STELLAR_EXPERT_BASE}/${segment}/contract/${id}`
      }
    case 'account':
      switch (explorer) {
        case 'stellarchain':
          return `${STELLARCHAIN_BASE}/${segment}/account/${id}`
        case 'horizon':
          return `${HORIZON_URLS[network]}/accounts/${id}`
        default:
          return `${STELLAR_EXPERT_BASE}/${segment}/account/${id}`
      }
    default:
      return null
  }
}

/**
 * Resolves a link for the given input, preferring the preference-derived URL
 * and falling back to core-provided links when the chosen explorer lacks
 * support for the requested kind.
 */
export function resolveExplorerLink(input: ExplorerLinkInput): string | null {
  const {
    kind,
    id,
    network = 'mainnet',
    explorer = DEFAULT_EXPLORER,
    fallback,
  } = input

  const preferred = buildExplorerLink(kind, id, explorer, network)
  if (preferred) return preferred

  if (kind === 'transaction') {
    if (fallback?.horizon_link) return fallback.horizon_link
    if (fallback?.explorer_link) return fallback.explorer_link
  } else {
    if (fallback?.explorer_link) return fallback.explorer_link
    if (fallback?.horizon_link) return fallback.horizon_link
  }

  return null
}

/** Builds a transaction link for the selected explorer. */
export function explorerTxUrl(
  txHash: string,
  explorer: ExplorerId = DEFAULT_EXPLORER,
  network: Network = 'mainnet'
): string {
  return (
    buildExplorerLink('transaction', txHash, explorer, network) ??
    `${STELLAR_EXPERT_BASE}/${networkSegment(network)}/tx/${txHash}`
  )
}

/** Builds a contract link for the selected explorer, falling back to core links when unsupported. */
export function explorerContractUrl(
  contractId: string,
  explorer: ExplorerId = DEFAULT_EXPLORER,
  network: Network = 'mainnet',
  fallback?: ExplorerLinkFallback
): string | null {
  return resolveExplorerLink({
    kind: 'contract',
    id: contractId,
    explorer,
    network,
    fallback,
  })
}

/** Builds an account link for the selected explorer, falling back to core links when unsupported. */
export function explorerAccountUrl(
  accountId: string,
  explorer: ExplorerId = DEFAULT_EXPLORER,
  network: Network = 'mainnet',
  fallback?: ExplorerLinkFallback
): string | null {
  return resolveExplorerLink({
    kind: 'account',
    id: accountId,
    explorer,
    network,
    fallback,
  })
}