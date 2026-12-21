'use client'

import React, { useRef, useState, useEffect } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { AlertPayload, AlertRuleType, Network } from '@/types'
import { explorerTxUrl, truncateId } from '@/lib/stellar'
import EmptyState from './EmptyState'
import { formatDateTime as defaultFormatDateTime } from '@/lib/format'
import { useTimezoneOptional } from './TimezoneProvider'
import AlertRuleBadge from './AlertRuleBadge'
import CopyButton from './CopyButton'
import WebhookLogCard from './WebhookLogCard'
import { useSortedLog } from '@/hooks/useSortedLog'

/** Network values shown in the filter dropdown, plus the "all" sentinel. */
const NETWORK_OPTIONS = ['all', 'mainnet', 'testnet', 'futurenet'] as const
type NetworkFilter = (typeof NETWORK_OPTIONS)[number]

/** URL query-param key used to persist the network filter across page loads. */
const NETWORK_PARAM = 'network'

interface WebhookLogProps {
  alerts: AlertPayload[]
  network: Network
  /** Optional shared timeline timestamps (sorted) to align rows across side-by-side logs. */
  sharedTimestamps?: number[]
  /** Optional ref for the scrollable container (e.g. for scroll synchronization). */
  scrollContainerRef?: React.RefObject<HTMLDivElement>
  /** Optional scroll event handler for synchronized scrolling. */
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void
}

const ruleTypes: AlertRuleType[] = [
  'LargeTransfer',
  'AdminFunctionCalled',
  'AnyTransaction',
  'FunctionCalled',
  'TransactionFailed',
  'HighFee',
]

// CSV export always operates on the full filtered set, not just the visible window.
function exportCSV(alerts: AlertPayload[]) {
  const rows = [
    ['Time', 'Rule', 'Tx Hash', 'Function', 'Amount'],
    ...alerts.map((a) => [
      new Date(a.timestamp).toLocaleString(),
      a.rule_triggered,
      a.transaction_hash,
      a.function_name ?? 'N/A',
      a.amount !== undefined ? `${a.amount} XLM` : 'N/A',
    ]),
  ]
  const csv = rows.map((r) => r.map((v) => `"${v}"`).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'alerts.csv'
  a.click()
  URL.revokeObjectURL?.(url)
}

// Fixed row height in px — keep in sync with the row className below.
const ROW_HEIGHT = 48

// Height of the scrollable viewport. Shows ~10 rows before scrolling.
const VIEWPORT_HEIGHT = 480

export default function WebhookLog({
  alerts,
  network,
  sharedTimestamps,
  scrollContainerRef,
  onScroll,
}: WebhookLogProps) {
  const [selectedFilter, setSelectedFilter] = useState<AlertRuleType | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  // ── Network filter ──────────────────────────────────────────────────────────
  // Initialise from the URL query param so the filter survives page loads and
  // can be shared via URL.  Falls back to 'all' when the param is absent or
  // has an unrecognised value.
  function readNetworkParam(): NetworkFilter {
    if (typeof window === 'undefined') return 'all'
    const param = new URLSearchParams(window.location.search).get(NETWORK_PARAM)
    return (NETWORK_OPTIONS as readonly string[]).includes(param ?? '') ? (param as NetworkFilter) : 'all'
  }

  const [networkFilter, setNetworkFilter] = useState<NetworkFilter>(readNetworkParam)

  // Persist network filter changes to the URL without triggering a navigation.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (networkFilter === 'all') {
      url.searchParams.delete(NETWORK_PARAM)
    } else {
      url.searchParams.set(NETWORK_PARAM, networkFilter)
    }
    window.history.replaceState(null, '', url.toString())
  }, [networkFilter])

  const tz = useTimezoneOptional()
  const formatDateTime = tz?.formatDateTime ?? defaultFormatDateTime

  const hasDateFilter = Boolean(dateFrom || dateTo)

  function clearDateFilter() {
    setDateFrom('')
    setDateTo('')
  }

  // Filtering operates on the full alerts array; only rendering is virtualised.
  const filteredAlerts = alerts.filter((a: AlertPayload) => {
    if (networkFilter !== 'all' && a.network !== networkFilter) return false
    if (selectedFilter && a.rule_triggered !== selectedFilter) return false
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase()
      if (!a.transaction_hash.toLowerCase().includes(q)) return false
    }
    if (dateFrom) {
      const fromTs = new Date(dateFrom).getTime()
      if (a.timestamp < fromTs) return false
    }
    if (dateTo) {
      // Include the entire "to" day by advancing to end-of-day
      const toTs = new Date(dateTo).getTime() + 86_400_000 - 1
      if (a.timestamp > toTs) return false
    }
    return true
  })

  // Sorting applies only to the standalone log; shared timelines keep their axis order (#651)
  const { sortedEntries: sortedAlerts, sortField, sortDirection, setSortField, setSortDirection } =
    useSortedLog(filteredAlerts, 'desc', 'timestamp')

  // When sharedTimestamps is provided, align rows to the shared timeline axis
  const timelineSlots: { timestamp: number; alert: AlertPayload | null }[] = sharedTimestamps
    ? sharedTimestamps.map((ts: number) => ({
        timestamp: ts,
        alert: filteredAlerts.find((a: AlertPayload) => a.timestamp === ts) ?? null,
      }))
    : sortedAlerts.map((a: AlertPayload) => ({ timestamp: a.timestamp, alert: a }))

  // Options map to a field and direction: failed first is ascending by delivery status (#651)
  const sortValue = sortField === 'delivery_status'
    ? (sortDirection === 'asc' ? 'failed-first' : 'delivered-first')
    : (sortDirection === 'desc' ? 'newest' : 'oldest')
  const handleSortChange = (value: string) => {
    if (value === 'newest') { setSortField('timestamp'); setSortDirection('desc') }
    if (value === 'oldest') { setSortField('timestamp'); setSortDirection('asc') }
    if (value === 'failed-first') { setSortField('delivery_status'); setSortDirection('asc') }
    if (value === 'delivered-first') { setSortField('delivery_status'); setSortDirection('desc') }
  }

  const internalRef = useRef<HTMLDivElement>(null)
  const parentRef = scrollContainerRef ?? internalRef

  const virtualizer = useVirtualizer({
    count: timelineSlots.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 5,
  })

  const virtualItems = virtualizer.getVirtualItems()
  // In non-layout environments (e.g. jsdom in unit tests), getVirtualItems() may be empty
  // because container dimensions are 0; fall back to rendering all items directly.
  const rowsToRender =
    virtualItems.length > 0
      ? virtualItems.map((v: { key: React.Key; index: number; start: number }) => ({
          key: v.key,
          index: v.index,
          start: v.start,
          slot: timelineSlots[v.index],
          virtual: true,
        }))
      : timelineSlots.map((slot, index) => ({
          key: index,
          index,
          start: index * ROW_HEIGHT,
          slot,
          virtual: false,
        }))

  if (alerts.length === 0 && (!sharedTimestamps || sharedTimestamps.length === 0)) {
    return (
      <EmptyState
        title="No alerts yet"
        description="Alerts will appear here once your contract triggers a matching rule."
      />
    )
  }

  const persistentFailures = alerts.filter((a: AlertPayload) => a.delivery_status === 'failed').length

  return (
    <div className="space-y-4">
      {persistentFailures > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>
            {persistentFailures} webhook {persistentFailures === 1 ? 'delivery has' : 'deliveries have'} persistently failed.
            Check your endpoint and alert rules.
          </span>
        </div>
      )}

      {/* Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:items-center">
        {/* Network filter dropdown — persisted in URL query param */}
        <select
          aria-label="Filter by network"
          value={networkFilter}
          onChange={(e) => setNetworkFilter(e.target.value as NetworkFilter)}
          className="w-full sm:w-auto px-3 py-1.5 rounded-lg text-xs bg-zinc-900 border border-zinc-700 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="all">All Networks</option>
          <option value="mainnet">Mainnet</option>
          <option value="testnet">Testnet</option>
          <option value="futurenet">Futurenet</option>
        </select>

        <div className="w-full sm:flex-1 sm:min-w-[200px]">
          <input
            type="text"
            placeholder="Search tx hash..."
            value={searchQuery}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearchQuery(e.target.value)}
            className="w-full px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-100 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <button
          onClick={() => setSelectedFilter(null)}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            selectedFilter === null
              ? 'bg-indigo-600 text-white'
              : 'border border-zinc-700 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          All Rules
        </button>
        {ruleTypes.map((type) => (
          <button
            key={type}
            onClick={() => setSelectedFilter(type)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              selectedFilter === type
                ? 'bg-indigo-600 text-white'
                : 'border border-zinc-700 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {type}
          </button>
        ))}
      </div>

      {/* Date range filter */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
        <label className="text-xs text-zinc-500 font-medium">Date range:</label>
        <input
          type="date"
          aria-label="Filter from date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="w-full sm:w-auto px-2 py-1 rounded-lg text-xs bg-zinc-900 border border-zinc-700 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <span className="text-xs text-zinc-600 hidden sm:inline">to</span>
        <input
          type="date"
          aria-label="Filter to date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="w-full sm:w-auto px-2 py-1 rounded-lg text-xs bg-zinc-900 border border-zinc-700 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        {hasDateFilter && (
          <button
            onClick={clearDateFilter}
            aria-label="Clear date filter"
            className="px-2 py-1 rounded-lg text-xs border border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:border-zinc-500 transition-colors"
          >
            Clear dates
          </button>
        )}
      </div>

      {/* Export and Results */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2">
          <span className="text-xs text-zinc-500">
            {filteredAlerts.length} of {alerts.length} alerts
          </span>
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
            <select
              aria-label="Sort log"
              value={sortValue}
              onChange={(e) => handleSortChange(e.target.value)}
              className="w-full sm:w-auto text-xs bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1.5 text-zinc-300"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="failed-first">Failed first</option>
              <option value="delivered-first">Delivered first</option>
            </select>
            <button
              onClick={() => exportCSV(filteredAlerts)}
              className="w-full sm:w-auto text-xs text-zinc-400 hover:text-zinc-200 transition-colors border border-zinc-700 rounded-md px-2 py-1.5"
            >
              Export CSV
            </button>
          </div>
        </div>

        {filteredAlerts.length === 0 && !sharedTimestamps ? (
          <p className="text-sm text-zinc-500 py-4">
            No alerts match the selected filter{searchQuery ? ` for "${searchQuery}"` : ''}.
          </p>
        ) : (
          <>
            {/* Mobile card layout */}
            <div className="md:hidden space-y-3">
              {timelineSlots.map((slot) => {
                const alert = slot.alert
                if (!alert) {
                  return (
                    <div key={`empty-${slot.timestamp}`} className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-4 text-xs text-zinc-500 italic">
                      <p className="text-[11px] uppercase tracking-wide text-zinc-500 mb-1">Time</p>
                      <p>{formatDateTime(slot.timestamp)}</p>
                      <p className="mt-2">No alert at this timestamp.</p>
                    </div>
                  )
                }
                const latency = alert.delivery_ms !== undefined
                  ? alert.delivery_ms < 1000 ? `${alert.delivery_ms} ms` : `${(alert.delivery_ms / 1000).toFixed(2)} s`
                  : undefined
                return (
                  <WebhookLogCard
                    key={`${alert.transaction_hash}-${alert.timestamp}-${alert.rule_triggered}`}
                    alert={alert}
                    network={network}
                    formattedTime={formatDateTime(alert.timestamp)}
                    formattedLatency={latency}
                    onViewPayload={() => {}}
                  />
                )
              })}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table role="table" aria-label="Alert history" className="w-full text-sm min-w-[760px]">
                <thead>
                  <tr className="border-b border-zinc-800">
                    {['Time', 'Rule', 'Tx Hash', 'Function', 'Amount', 'Latency'].map((h) => (
                      <th key={h} scope="col" className="pb-3 pr-4 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {timelineSlots.map((slot) => {
                    const alert = slot.alert
                    return (
                      <tr key={`${slot.timestamp}-${alert?.transaction_hash ?? 'empty'}`} className="border-b border-zinc-800/50 hover:bg-zinc-800/30 transition-colors">
                        <td className="py-3 pr-4 text-zinc-400 whitespace-nowrap text-xs">{formatDateTime(slot.timestamp)}</td>
                        {alert ? (
                          <>
                            <td className="py-3 pr-4">
                              {ruleTypes.includes(alert.rule_triggered as AlertRuleType) ? (
                                <AlertRuleBadge type={alert.rule_triggered as AlertRuleType} />
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border bg-zinc-800 text-zinc-300 border-zinc-700 w-fit">
                                  {alert.rule_triggered}
                                </span>
                              )}
                              {alert.rule_name && (
                                <p className="text-xs text-zinc-400 truncate mt-0.5" title={alert.rule_name}>{alert.rule_name}</p>
                              )}
                            </td>
                            <td className="py-3 pr-4">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <a href={explorerTxUrl(alert.network ?? network, alert.transaction_hash)} target="_blank" rel="noopener noreferrer" className="font-mono text-indigo-400 hover:text-indigo-300 transition-colors">
                                  {truncateId(alert.transaction_hash)}
                                </a>
                                <CopyButton value={alert.transaction_hash} label="Copy transaction hash" />
                              </div>
                            </td>
                            <td className="py-3 pr-4 font-mono text-zinc-400 text-xs truncate">{alert.function_name ?? 'N/A'}</td>
                            <td className="py-3 pr-4 text-zinc-400 text-xs">{alert.amount !== undefined ? `${alert.amount} XLM` : 'N/A'}</td>
                            <td className="py-3 pr-4 text-zinc-400 text-xs whitespace-nowrap">
                              {alert.delivery_ms !== undefined ? (alert.delivery_ms < 1000 ? `${alert.delivery_ms} ms` : `${(alert.delivery_ms / 1000).toFixed(2)} s`) : '—'}
                            </td>
                          </>
                        ) : (
                          <td colSpan={5} className="py-3 pr-4 text-zinc-600 text-xs italic">— No alert at this timestamp —</td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
