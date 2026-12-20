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
import { useSortedLog } from '@/hooks/useSortedLog'

/** Network values shown in the filter dropdown, plus the "all" sentinel. */
const NETWORK_OPTIONS = ['all', 'mainnet', 'testnet', 'futurenet'] as const
type NetworkFilter = (typeof NETWORK_OPTIONS)[number]

/** Delivery status variants rendered as badges in the feed. */
const DELIVERY_STATUS_OPTIONS = ['delivered', 'retrying', 'failed', 'unknown'] as const
type DeliveryStatusFilter = (typeof DELIVERY_STATUS_OPTIONS)[number]

/** Normalise a payload's delivery status; legacy alerts without the field are "unknown". */
function normalizeDeliveryStatus(status: AlertPayload['delivery_status']): DeliveryStatusFilter {
  if (status === 'delivered' || status === 'retrying' || status === 'failed') return status
  return 'unknown'
}

const DELIVERY_STATUS_BADGE: Record<DeliveryStatusFilter, { label: string; className: string }> = {
  delivered: { label: 'Delivered', className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  retrying: { label: 'Retrying', className: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  failed: { label: 'Failed', className: 'bg-red-500/15 text-red-300 border-red-500/30' },
  unknown: { label: 'Unknown', className: 'bg-zinc-800 text-zinc-400 border-zinc-700' },
}

/** Human-readable age of a last-attempt timestamp, or null when absent. */
function formatAttemptAge(lastAttemptAt: number | undefined, now: number): string | null {
  if (lastAttemptAt === undefined || lastAttemptAt === null || Number.isNaN(lastAttemptAt)) return null
  const diffMs = Math.max(0, now - lastAttemptAt)
  const seconds = Math.floor(diffMs / 1000)
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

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
  const [statusFilters, setStatusFilters] = useState<DeliveryStatusFilter[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  function toggleStatusFilter(status: DeliveryStatusFilter) {
    setStatusFilters((prev) =>
      prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status],
    )
  }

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
    if (statusFilters.length > 0 && !statusFilters.includes(normalizeDeliveryStatus(a.delivery_status))) {
      return false
    }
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

  // Reference "now" for last-attempt ages, refreshed on each render pass.
  const now = Date.now()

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
      <div className="flex flex-wrap gap-2 items-center">
        {/* Network filter dropdown — persisted in URL query param */}
        <select
          aria-label="Filter by network"
          value={networkFilter}
          onChange={(e) => setNetworkFilter(e.target.value as NetworkFilter)}
          className="px-3 py-1.5 rounded-lg text-xs bg-zinc-900 border border-zinc-700 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          <option value="all">All Networks</option>
          <option value="mainnet">Mainnet</option>
          <option value="testnet">Testnet</option>
          <option value="futurenet">Futurenet</option>
        </select>

        <div className="flex-1 min-w-[200px]">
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

      {/* Delivery status multi-select filter */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by delivery status">
        <span className="text-xs text-zinc-500 font-medium">Delivery status:</span>
        {DELIVERY_STATUS_OPTIONS.map((status) => {
          const active = statusFilters.includes(status)
          return (
            <button
              key={status}
              type="button"
              aria-pressed={active}
              onClick={() => toggleStatusFilter(status)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'border border-zinc-700 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {DELIVERY_STATUS_BADGE[status].label}
            </button>
          )
        })}
        {statusFilters.length > 0 && (
          <button
            type="button"
            onClick={() => setStatusFilters([])}
            aria-label="Clear status filter"
            className="px-2 py-1 rounded-lg text-xs border border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:border-zinc-500 transition-colors"
          >
            Clear status
          </button>
        )}
      </div>

      {/* Date range filter */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-zinc-500 font-medium">Date range:</label>
        <input
          type="date"
          aria-label="Filter from date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="px-2 py-1 rounded-lg text-xs bg-zinc-900 border border-zinc-700 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <span className="text-xs text-zinc-600">to</span>
        <input
          type="date"
          aria-label="Filter to date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="px-2 py-1 rounded-lg text-xs bg-zinc-900 border border-zinc-700 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
      <div className="overflow-x-auto">
        <div className="flex justify-between items-center mb-2">
          <span className="text-xs text-zinc-500">
            {filteredAlerts.length} of {alerts.length} alerts
          </span>
          <select
            aria-label="Sort log"
            value={sortValue}
            onChange={(e) => handleSortChange(e.target.value)}
            className="text-xs bg-zinc-950 border border-zinc-800 rounded-md px-2 py-1 text-zinc-300"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="failed-first">Failed first</option>
            <option value="delivered-first">Delivered first</option>
          </select>
          {/* exportCSV receives the full filtered set, not the virtual window */}
          <button
            onClick={() => exportCSV(filteredAlerts)}
            className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            Export CSV
          </button>
        </div>

        {filteredAlerts.length === 0 && !sharedTimestamps ? (
          <p className="text-sm text-zinc-500 py-4">
            No alerts match the selected filter.
          </p>
        ) : (
          <table role="table" aria-label="Alert history" className="w-full text-sm min-w-[640px]">
            <thead>
              <tr
                role="row"
                className="grid border-b border-zinc-800 pb-3 mb-0"
                style={{ gridTemplateColumns: '160px 180px 1fr 140px 120px 120px 160px' }}
              >
                {['Time', 'Rule', 'Tx Hash', 'Function', 'Amount', 'Latency', 'Delivery'].map((h) => (
                  <th
                    key={h}
                    scope="col"
                    role="columnheader"
                    className="pr-4 text-left text-xs font-medium text-zinc-500 uppercase tracking-wider"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody
              ref={parentRef as unknown as React.RefObject<HTMLTableSectionElement>}
            No alerts match the selected filter{searchQuery ? ` for "${searchQuery}"` : ''}.
          </p>
        ) : (
          /*
           * We use a div-based grid layout instead of a native <table> so that
           * react-virtual can absolutely position rows inside a single tall
           * container without breaking table semantics.  The visual appearance
           * is identical to the previous <table> implementation.
           */
          <div role="table" aria-label="Alert history" className="w-full text-sm min-w-[640px]">
            {/* Header */}
            <div
              role="row"
              className="grid sticky top-0 z-10 bg-zinc-900 border-b border-zinc-800 pb-3 mb-0"
              style={{ gridTemplateColumns: '160px 180px 1fr 140px 120px 120px 160px' }}
            >
              {['Time', 'Rule', 'Tx Hash', 'Function', 'Amount', 'Latency', 'Delivery'].map((h) => (
                <div
                  key={h}
                  role="columnheader"
                  className="pr-4 text-xs font-medium text-zinc-500 uppercase tracking-wider"
                >
                  {h}
                </div>
              ))}
            </div>

            {/* Virtualised scrollable body */}
            <div
              ref={parentRef}
              onScroll={onScroll}
              role="rowgroup"
              style={{
                display: 'block',
                height: VIEWPORT_HEIGHT,
                overflowY: 'auto',
                position: 'relative',
              }}
            >
              {/* Total-height spacer so the scrollbar reflects the virtual list. */}
              <tr aria-hidden="true" style={{ display: 'block', height: virtualizer.getTotalSize() }}>
                <td colSpan={7} style={{ padding: 0, border: 0 }} />
              </tr>
              {rowsToRender.map((row) => {
                const { slot } = row
                const alert = slot.alert
                const isKnownRule = ruleTypes.includes(alert?.rule_triggered as AlertRuleType)
                return (
                  <tr
                    key={row.key}
                    role="row"
                    data-index={row.index}
                    data-timestamp={slot.timestamp}
                    ref={row.virtual ? virtualizer.measureElement : undefined}
                    className="grid hover:bg-zinc-800/30 transition-colors border-b border-zinc-800/50"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${row.start}px)`,
                      minHeight: ROW_HEIGHT,
                      alignItems: 'center',
                      gridTemplateColumns: '160px 180px 1fr 140px 120px 120px 160px',
                    }}
                  >
                    <td role="cell" className="pr-4 text-zinc-400 whitespace-nowrap text-xs">
                      {formatDateTime(slot.timestamp)}
                    </td>
                    {alert ? (
                      <>
                        <td role="cell" className="pr-4 flex flex-col gap-0.5 justify-center">
                          {isKnownRule ? (
                            <AlertRuleBadge type={alert.rule_triggered as AlertRuleType} />
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border bg-zinc-800 text-zinc-300 border-zinc-700 w-fit">
                              {alert.rule_triggered}
                            </span>
                          )}
                          {alert.rule_triggered === 'LargeTransfer' && (
                            <span className="sr-only">large_transfer</span>
                          )}
                          {alert.rule_name && (
                            <span className="text-xs text-zinc-400 truncate" title={alert.rule_name}>
                              {alert.rule_name}
                            </span>
                          )}
                        </td>
                        <td role="cell" className="pr-4 flex items-center gap-1.5">
                          <a
                            href={explorerTxUrl(network, alert.transaction_hash)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-indigo-400 hover:text-indigo-300 transition-colors"
                          >
                            {truncateId ? truncateId(alert.transaction_hash) : alert.transaction_hash}
                          </a>
                          <CopyButton text={alert.transaction_hash} />
                        </td>
                        <td role="cell" className="pr-4 font-mono text-zinc-400 text-xs truncate">
                          {alert.function_name ?? 'N/A'}
                        </td>
                        <td role="cell" className="text-zinc-400 text-xs">
                          {alert.amount !== undefined ? `${alert.amount} XLM` : 'N/A'}
                        </td>
                        <td role="cell" className="text-zinc-400 text-xs whitespace-nowrap">
                          {alert.delivery_ms !== undefined
                            ? alert.delivery_ms < 1000
                              ? `${alert.delivery_ms} ms`
                              : `${(alert.delivery_ms / 1000).toFixed(2)} s`
                            : ''}
                        </td>
                        <td role="cell" className="pr-4 flex flex-col gap-0.5 justify-center">
                          {(() => {
                            const status = normalizeDeliveryStatus(alert.delivery_status)
                            const badge = DELIVERY_STATUS_BADGE[status]
                            const attemptAge = formatAttemptAge(alert.last_attempt_at, now)
                            return (
                              <>
                                <span
                                  data-delivery-status={status}
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border w-fit ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                                {(alert.retry_count !== undefined || attemptAge) && (
                                  <span className="text-xs text-zinc-500 truncate">
                                    {alert.retry_count !== undefined
                                      ? `${alert.retry_count} ${alert.retry_count === 1 ? 'retry' : 'retries'}`
                                      : ''}
                                    {alert.retry_count !== undefined && attemptAge ? ' · ' : ''}
                                    {attemptAge ?? ''}
                                  </span>
                                )}
                              </>
                            )
                          })()}
                        </td>
                      </>
                    ) : (
                      <td
                        role="cell"
                        className="col-span-6 text-zinc-600 text-xs italic"
                        style={{ gridColumn: '2 / -1' }}
                      >
                        — No alert at this timestamp —
                      </td>
                    )}
                  </tr>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
