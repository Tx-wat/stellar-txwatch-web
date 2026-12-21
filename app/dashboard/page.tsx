'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { useWindowVirtualizer } from '@tanstack/react-virtual'
import { useContracts } from '@/hooks/useContracts'
import { useTodayAlertCount, useLastAlertTimes } from '@/hooks/useAlerts'
import ContractCard from '@/components/ContractCard'
import EmptyState from '@/components/EmptyState'
import NetworkBadge from '@/components/NetworkBadge'
import ApiModeBadge from '@/components/ApiModeBadge'
import NetworkHealthTiles from '@/components/NetworkHealthTiles'
import StorageQuotaBanner from '@/components/StorageQuotaBanner'
import { Network, WatchedContract } from '@/types'
import { selectContractCountsByGroup, selectContractCountsByNetwork } from '@/lib/alertSelectors'
import { useMemo } from 'react'

const NetworkPie = dynamic(() => import('@/components/NetworkPie'), {
  ssr: false,
  loading: () => <div className="h-24 w-24 rounded-full bg-zinc-800 animate-pulse mx-auto" aria-hidden="true" />,
})

function useGridColumns() {
  const [cols, setCols] = useState(1)

  useEffect(() => {
    const update = () => {
      const w = window.innerWidth
      setCols(w >= 1024 ? 3 : w >= 640 ? 2 : 1)
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  return cols
}

export default function DashboardPage() {
  const { contracts, loading, update } = useContracts()
  const alertsToday = useTodayAlertCount()
  const lastAlertTimes = useLastAlertTimes()
  const cols = useGridColumns()
  const gridRef = useRef<HTMLDivElement>(null)
  const rowCount = Math.ceil(contracts.length / cols)
  const rowVirtualizer = useWindowVirtualizer({
    count: rowCount,
    estimateSize: () => 180,
    overscan: 2,
    scrollMargin: gridRef.current?.offsetTop ?? 0,
  })

  // #743: paused-contracts widget. Resumed ids are hidden immediately
  // (optimistic) and only removed from this set if the storage write throws.
  const [optimisticResumedIds, setOptimisticResumedIds] = useState<Set<string>>(new Set())
  const [resumeError, setResumeError] = useState<string | null>(null)
  const [pausedExpanded, setPausedExpanded] = useState(false)

  function handleResumeContract(contract: WatchedContract) {
    setOptimisticResumedIds((prev) => new Set(prev).add(contract.id))
    setResumeError(null)
    try {
      update({ ...contract, enabled: true, updated_at: Date.now() })
    } catch (err) {
      setOptimisticResumedIds((prev) => {
        const next = new Set(prev)
        next.delete(contract.id)
        return next
      })
      setResumeError(`Couldn't resume "${contract.label}" — ${err instanceof Error ? err.message : 'storage write failed'}.`)
    }
  }

  const pausedContractsList = useMemo(
    () => contracts.filter((c) => c.enabled === false && !optimisticResumedIds.has(c.id)),
    [contracts, optimisticResumedIds]
  )

  const activeContracts = contracts.length - pausedContractsList.length
  const pausedContracts = pausedContractsList.length
  const activeWebhooks = contracts.filter((c) => c.webhook_url).length
  const activeRules = contracts.reduce((sum, c) => sum + c.rules.length, 0)
  const networkCounts = useMemo(() => selectContractCountsByNetwork(contracts), [contracts])
  const networkSummary = (['mainnet', 'testnet', 'futurenet'] as Network[])
    .filter((network) => networkCounts[network])
    .map((network) => ({ network, count: networkCounts[network] }))
  const groupCounts = useMemo(() => selectContractCountsByGroup(contracts), [contracts])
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

      <StorageQuotaBanner />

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

      {/* Paused contracts widget (#743) */}
      {pausedContractsList.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">Paused contracts ({pausedContractsList.length})</h2>
            {pausedContractsList.length > 3 && (
              <button
                type="button"
                onClick={() => setPausedExpanded((v) => !v)}
                className="text-xs text-indigo-400 hover:text-indigo-300"
              >
                {pausedExpanded ? 'Show less' : `Show all ${pausedContractsList.length}`}
              </button>
            )}
          </div>
          {resumeError && <p className="text-xs text-red-400">{resumeError}</p>}
          <ul className="divide-y divide-zinc-800">
            {(pausedExpanded ? pausedContractsList : pausedContractsList.slice(0, 3)).map((c) => (
              <li key={c.id} className="flex items-center justify-between py-2 gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <NetworkBadge network={c.network} />
                  <span className="text-sm text-zinc-200 truncate">{c.label}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleResumeContract(c)}
                  className="shrink-0 px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs text-zinc-200 transition-colors"
                >
                  Resume
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Network health */}
      <NetworkHealthTiles />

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
        <div ref={gridRef}>
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const start = virtualRow.index * cols
              const rowContracts = contracts.slice(start, start + cols)
              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start - rowVirtualizer.options.scrollMargin}px)`,
                  }}
                >
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-4">
                    {rowContracts.map((c) => (
                      <ContractCard key={c.id} contract={c} lastAlertTime={lastAlertTimes[c.contract_id]} />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
