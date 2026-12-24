'use client'

import Link from 'next/link'
import type { WatchedContract } from '@/types'
import { selectContractStatusCounts } from '@/lib/contractStatus'

interface ContractStatusStripProps {
  contracts: WatchedContract[]
}

/**
 * Overview strip of incomplete or inactive registrations. Each tile links to the
 * contracts list with the matching `filter` param applied. When every count is
 * zero, a fixed empty-state line is rendered instead of the tiles.
 */
export default function ContractStatusStrip({ contracts }: ContractStatusStripProps) {
  const counts = selectContractStatusCounts(contracts)
  const tiles = [
    { label: 'Unverified', value: counts.unverified, href: '/contracts?filter=unverified' },
    { label: 'Paused', value: counts.paused, href: '/contracts?filter=paused' },
    { label: 'No webhook', value: counts.noWebhook, href: '/contracts?filter=no-webhook' },
  ]
  const allZero = tiles.every((t) => t.value === 0)

  return (
    <section aria-label="Contract status overview" data-testid="contract-status-strip">
      {allZero ? (
        <p className="text-sm text-zinc-500">All contracts are verified, active and have a webhook.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {tiles.map((tile) => (
            <Link
              key={tile.label}
              href={tile.href}
              className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 hover:border-zinc-600 transition-colors"
            >
              <span className="text-sm text-zinc-400">{tile.label}</span>
              <span className="text-lg font-semibold text-zinc-100">{tile.value}</span>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
