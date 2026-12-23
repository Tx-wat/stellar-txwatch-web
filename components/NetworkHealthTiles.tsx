'use client'

import { useEffect, useState } from 'react'
import type { Network } from '@/types'
import NetworkBadge from './NetworkBadge'
import {
  getEndpointProbes,
  getHealthBucket,
  getLatestProbe,
  type EndpointProbe,
  type HealthBucket,
} from '@/lib/endpointHealth'
import { probeNetworkNow } from '@/lib/stellar'

const NETWORKS: Network[] = ['mainnet', 'testnet', 'futurenet']

const BUCKET_LABEL: Record<HealthBucket, string> = {
  fresh: 'Reachable',
  aging: 'Last probe aging',
  unknown: 'Unknown',
}

const BUCKET_CLASS: Record<HealthBucket, string> = {
  fresh: 'text-emerald-400',
  aging: 'text-amber-400',
  unknown: 'text-zinc-500',
}

function formatAge(ms: number): string {
  if (ms < 60_000) return 'just now'
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 60) return `${minutes} min ago`
  return `${Math.floor(minutes / 60)} h ago`
}

/**
 * Per-network RPC health tiles built from stored probe outcomes. No background
 * polling: the log is read on mount and refreshed only by the "Probe now" action.
 */
export default function NetworkHealthTiles() {
  const [probes, setProbes] = useState<EndpointProbe[]>([])
  const [loaded, setLoaded] = useState(false)
  const [probing, setProbing] = useState<Network | null>(null)

  useEffect(() => {
    setProbes(getEndpointProbes())
    setLoaded(true)
  }, [])

  async function handleProbe(network: Network) {
    setProbing(network)
    try {
      await probeNetworkNow(network)
    } finally {
      setProbes(getEndpointProbes())
      setProbing(null)
    }
  }

  if (!loaded) return null
  const now = Date.now()

  return (
    <section aria-label="Network health" className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {NETWORKS.map((network) => {
        const latest = getLatestProbe(network, probes)
        const bucket = getHealthBucket(latest, now)
        return (
          <div key={network} className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <NetworkBadge network={network} />
              <span className={`text-xs font-medium ${BUCKET_CLASS[bucket]}`}>
                {latest && bucket !== 'unknown' ? BUCKET_LABEL[bucket] : BUCKET_LABEL.unknown}
              </span>
            </div>
            <dl className="mt-4 space-y-1 text-xs text-zinc-400">
              <div className="flex justify-between">
                <dt>Latency</dt>
                <dd className="text-zinc-200">
                  {latest?.ok && latest.latencyMs !== null && bucket !== 'unknown' ? `${latest.latencyMs} ms` : '—'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt>Last probe</dt>
                <dd className="text-zinc-200">{!latest ? 'Never' : bucket === 'unknown' ? 'Stale, probe again' : formatAge(now - latest.timestamp)}</dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => handleProbe(network)}
              disabled={probing !== null}
              className="mt-4 w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-600 disabled:opacity-50"
            >
              {probing === network ? 'Probing…' : 'Probe now'}
            </button>
          </div>
        )
      })}
    </section>
  )
}
