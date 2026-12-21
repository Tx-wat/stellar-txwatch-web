import type { Network } from '@/types'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import {
  ENDPOINT_HEALTH_FRESH_MS,
  ENDPOINT_HEALTH_STALE_MS,
  MAX_ENDPOINT_PROBES_PER_NETWORK,
} from '@/lib/constants'

/**
 * Bounded log of endpoint probe outcomes (Soroban RPC reachability and latency).
 *
 * Probes are recorded as a side effect of verification flows that already hit
 * the RPC, and on an explicit user action. Nothing here polls in the background.
 */

export interface EndpointProbe {
  network: Network
  ok: boolean
  latencyMs: number | null
  timestamp: number
}

export type HealthBucket = 'fresh' | 'aging' | 'unknown'

const NETWORKS: Network[] = ['mainnet', 'testnet', 'futurenet']

function getStorage(): Storage | undefined {
  if (typeof window === 'undefined') return undefined
  return window.localStorage
}

function isProbe(value: unknown): value is EndpointProbe {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.network === 'string' &&
    NETWORKS.includes(v.network as Network) &&
    typeof v.ok === 'boolean' &&
    (v.latencyMs === null || typeof v.latencyMs === 'number') &&
    typeof v.timestamp === 'number'
  )
}

export function getEndpointProbes(): EndpointProbe[] {
  const storage = getStorage()
  if (!storage) return []
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEYS.ENDPOINT_HEALTH) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isProbe) : []
  } catch {
    return []
  }
}

/** Appends a probe outcome, keeping only the newest entries per network. */
export function recordEndpointProbe(probe: EndpointProbe): void {
  const storage = getStorage()
  if (!storage) return
  const all = getEndpointProbes()
  const forNetwork = all.filter((p) => p.network === probe.network)
  const kept = [...forNetwork, probe].slice(-MAX_ENDPOINT_PROBES_PER_NETWORK)
  const others = all.filter((p) => p.network !== probe.network)
  storage.setItem(STORAGE_KEYS.ENDPOINT_HEALTH, JSON.stringify([...others, ...kept]))
}

/** Most recent probe for a network, or null if none was recorded. */
export function getLatestProbe(network: Network, probes: EndpointProbe[] = getEndpointProbes()): EndpointProbe | null {
  let latest: EndpointProbe | null = null
  for (const p of probes) {
    if (p.network === network && (!latest || p.timestamp > latest.timestamp)) latest = p
  }
  return latest
}

export function getHealthBucket(probe: EndpointProbe | null, now: number = Date.now()): HealthBucket {
  if (!probe) return 'unknown'
  const age = now - probe.timestamp
  if (age < 0 || age >= ENDPOINT_HEALTH_STALE_MS) return 'unknown'
  if (age < ENDPOINT_HEALTH_FRESH_MS) return 'fresh'
  return 'aging'
}

/**
 * Times a lightweight RPC call against the network and records the outcome.
 * The RPC call is injected so this module stays free of network code.
 */
export async function probeAndRecord(
  network: Network,
  rpcCall: (network: Network) => Promise<unknown>,
  now: () => number = Date.now,
): Promise<EndpointProbe> {
  const start = now()
  let ok = false
  try {
    await rpcCall(network)
    ok = true
  } catch {
    ok = false
  }
  const probe: EndpointProbe = {
    network,
    ok,
    latencyMs: ok ? Math.max(0, now() - start) : null,
    timestamp: now(),
  }
  recordEndpointProbe(probe)
  return probe
}
