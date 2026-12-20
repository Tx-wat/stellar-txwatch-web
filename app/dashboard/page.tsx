'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useContracts } from '@/hooks/useContracts'
import { useTodayAlertCount, useLastAlertTimes } from '@/hooks/useAlerts'
import { useRecentlyViewed } from '@/hooks/useRecentlyViewed'
import ContractCard from '@/components/ContractCard'
import EmptyState from '@/components/EmptyState'
import NetworkBadge from '@/components/NetworkBadge'
import ApiModeBadge from '@/components/ApiModeBadge'
import { Network } from '@/types'

export default function DashboardPage() {
  const { contracts, loading } = useContracts()
  const alertsToday = useTodayAlertCount()
  const lastAlertTimes = useLastAlertTimes()
  const {
    pinnedIds,
    recentIds,
    togglePin,
    clearRecents,
  } = useRecentlyViewed()
  const [confirmingClear, setConfirmingClear] = useState(false)

  const contractById = new Map(contracts.map((c) => [c.id, c]))
  const pinnedContracts = pinnedIds
    .map((id) => contractById.get(id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
  const pinnedIdSet = new Set(pinnedIds)
  const recentContracts = recentIds
    .filter((id) => !pinnedIdSet.has(id))
    .map((id) => contractById.get(id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
  const hasRecentlyViewed = pinnedContracts.length > 0 || recentContracts.length > 0
=======

  const activeContracts = contracts.filter((c) => c.enabled).length
  const pausedContracts = contracts.length - activeContracts
  const activeWebhooks = contracts.filter((c) => c.webhook_url).length
  const activeRules = contracts.reduce((sum, c) => sum + c.rules.length, 0)
  const networkCounts = contracts.reduce<Record<Network, number>>((counts, contract) => {
    counts[contract.network] = (counts[contract.network] ?? 0) + 1
    return counts
  }, {} as Record<Network, number>)
  const networkSummary = (['mainnet', 'testnet', 'futurenet'] as Network[])
    .filter((network) => networkCounts[network])
    .map((network) => ({ network, count: networkCounts[network] }))
  const groupCounts = contracts.reduce<Record<string, number>>((counts, contract) => {
    const group = contract.group?.trim() || 'Ungrouped'
    counts[group] = (counts[group] ?? 0) + 1
    return counts
  }, {} as Record<string, number>)
  const groupSummary = Object.entries(groupCounts).sort(([a], [b]) => {
    if (a === 'Ungrouped') return 1
    if (b === 'Ungrouped') return -1
    return a.localeCompare(b)
  })

  if (loading) return null

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-zinc-100">Dashboard</h1>
            <ApiModeBadge />
          </div>
          <p className="text-sm text-zinc-500 mt-1">Monitor your Soroban contracts in real time</p>
        </div>
        <Link
          href="/contracts/new"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Add Contract
        </Link>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <Link href="/contracts" className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 hover:border-zinc-600 transition-colors">
          <p className="text-2xl font-bold text-zinc-100">{contracts.length}</p>
          <p className="text-xs text-zinc-500 mt-1">Contracts Watched</p>
          <div className="mt-4 flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              {activeContracts} active
            </span>
            <span className="inline-flex items-center gap-1.5 text-zinc-500">
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-500" />
              {pausedContracts} paused
            </span>
          </div>
        </Link>

        {[
          { label: 'Alerts Today', value: alertsToday, href: '/contracts?filter=alerts' },
          { label: 'Active Webhooks', value: activeWebhooks, href: '/contracts?filter=webhooks' },
          {
            label: 'Alert Rules Active',
            value: activeRules,
            href: '/contracts?filter=rules',
          },
        ].map((stat) => (
          <Link key={stat.label} href={stat.href} className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 hover:border-zinc-600 transition-colors">
            <p className="text-2xl font-bold text-zinc-100">{stat.value}</p>
            <p className="text-xs text-zinc-500 mt-1">{stat.label}</p>
          </Link>
        ))}

        <Link href="/contracts" className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 hover:border-zinc-600 transition-colors">
          <p className="text-2xl font-bold text-zinc-100">{Object.keys(networkCounts).length}</p>
          <p className="text-xs text-zinc-500 mt-1">Networks in use</p>
          <div className="mt-4">
            <NetworkPie data={networkSummary} />
          </div>
          <div className="mt-4 space-y-2">
            {networkSummary.length > 0 ? (
              networkSummary.map(({ network, count }) => (
                <div key={network} className="flex items-center justify-between rounded-full bg-zinc-950/70 px-3 py-2 text-sm text-zinc-300">
                  <span className="inline-flex items-center gap-2">
                    <NetworkBadge network={network} />
                    {network.charAt(0).toUpperCase() + network.slice(1)}
                  </span>
                  <span className="font-semibold text-zinc-100">{count}</span>
                </div>
              ))
            ) : (
              <p className="text-sm text-zinc-500 mt-2">No networks configured yet.</p>
            )}
          </div>
        </Link>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
          <p className="text-2xl font-bold text-zinc-100">{groupSummary.length}</p>
          <p className="text-xs text-zinc-500 mt-1">Groups</p>
          <div className="mt-4 space-y-2">
            {groupSummary.length > 0 ? (
              groupSummary.map(([group, count]) => (
                <Link
                  key={group}
                  href={`/contracts?group=${encodeURIComponent(group)}`}
                  className="flex items-center justify-between rounded-full bg-zinc-950/70 px-3 py-2 text-sm text-zinc-300 hover:bg-zinc-800 transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <svg className="w-3.5 h-3.5 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                    </svg>
                    {group}
                  </span>
                  <span className="font-semibold text-zinc-100">{count}</span>
                </Link>
              ))
            ) : (
              <p className="text-sm text-zinc-500 mt-2">No groups configured yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Recently viewed */}
      {hasRecentlyViewed && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-zinc-100">Recently Viewed</h2>
            {confirmingClear ? (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-zinc-400">Clear recents? Pinned entries are kept.</span>
                <button
                  type="button"
                  onClick={() => {
                    clearRecents()
                    setConfirmingClear(false)
                  }}
                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-medium transition-colors"
                >
                  Confirm clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingClear(false)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-medium transition-colors"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingClear(true)}
                disabled={recentContracts.length === 0}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-300 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Clear all
              </button>
            )}
          </div>

          {pinnedContracts.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Pinned ({pinnedContracts.length})
              </h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {pinnedContracts.map((c) => (
                  <div key={c.id} className="relative">
                    <ContractCard contract={c} lastAlertTime={lastAlertTimes[c.contract_id]} />
                    <button
                      type="button"
                      onClick={() => togglePin(c.id)}
                      aria-label={`Unpin ${c.name}`}
                      className="absolute top-2 right-2 px-2 py-1 rounded-md bg-zinc-800/90 hover:bg-zinc-700 text-xs text-amber-300 transition-colors"
                    >
                      Unpin
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {recentContracts.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Recents ({recentContracts.length})
              </h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {recentContracts.map((c) => (
                  <div key={c.id} className="relative">
                    <ContractCard contract={c} lastAlertTime={lastAlertTimes[c.contract_id]} />
                    <button
                      type="button"
                      onClick={() => togglePin(c.id)}
                      aria-label={`Pin ${c.name}`}
                      className="absolute top-2 right-2 px-2 py-1 rounded-md bg-zinc-800/90 hover:bg-zinc-700 text-xs text-zinc-300 transition-colors"
                    >
                      Pin
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Contract list */}
      {contracts.length === 0 ? (
        <EmptyState
          title="No contracts registered"
          description="Add your first Soroban contract to start monitoring transactions and receiving alerts."
          action={
            <Link
              href="/contracts/new"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
            >
              Add Contract
            </Link>
          }
        />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {contracts.map((c) => (
            <ContractCard key={c.id} contract={c} lastAlertTime={lastAlertTimes[c.contract_id]} />
          ))}
        </div>
      )}
    </div>
  )
}
