'use client'

import { useEffect, useState, useMemo, useRef, type KeyboardEvent, type FocusEvent } from 'react'
import { getNextFeedIndex, findFeedIndexByKey } from '@/lib/feedNavigation'
import Link from 'next/link'
import { useContracts } from '@/hooks/useContracts'
import { getAllAlerts, onAlertsChange } from '@/lib/storage'
import { selectAlertCountsByNetwork, selectAlertCountsByRuleType, selectLastAlertTimes } from '@/lib/alertSelectors'
import { WatchedContract, AlertPayload, Network } from '@/types'
import { formatDate } from '@/lib/format'
import { formatAmountValue } from '@/lib/formatAmount'
import { truncateId } from '@/lib/stellar'
import NetworkBadge from '@/components/NetworkBadge'
import { STORAGE_KEYS } from '@/lib/storageKeys'

/** Exports the provided alerts as a CSV file download. */
function exportAlertHistoryCSV(alerts: AlertPayload[], contractMap: Record<string, WatchedContract>) {
  const rows = [
    ['Time', 'Contract', 'Network', 'Rule', 'Rule Name', 'Tx Hash', 'Function', 'Amount', 'Delivery Status', 'Retry Count', 'Last Attempt', 'Latency'],
    ...alerts.map((a) => [
      new Date(a.timestamp).toLocaleString(),
      contractMap[a.contract_id]?.label || a.contract_id,
      a.network,
      a.rule_triggered,
      a.rule_name ?? '',
      a.transaction_hash,
      a.function_name ?? 'N/A',
      a.amount !== undefined ? `${a.amount} XLM` : 'N/A',
      a.delivery_status ?? 'unknown',
      a.delivery_retry_count !== undefined ? String(a.delivery_retry_count) : 'N/A',
      a.delivery_last_attempt ? new Date(a.delivery_last_attempt).toLocaleString() : 'N/A',
      a.delivery_ms !== undefined
        ? a.delivery_ms < 1000
          ? `${a.delivery_ms} ms`
          : `${(a.delivery_ms / 1000).toFixed(2)} s`
        : 'N/A',
    ]),
  ]
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `alert-history-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 100)
}

export default function GlobalAlertsPage() {
  const { contracts } = useContracts()
  const [allAlerts, setAllAlerts] = useState<AlertPayload[]>([])
  const [mounted, setMounted] = useState(false)
  const [searchHash, setSearchHash] = useState('')
  const [selectedNetwork, setSelectedNetwork] = useState<Network | 'all'>('all')
  const [selectedContract, setSelectedContract] = useState<string>('all')
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc')

  const [snoozeTick, setSnoozeTick] = useState(0)
  useEffect(() => {
    const loadAlerts = () => {
      const alerts = loadAllAlerts()
      setAllAlerts(alerts)
      setMounted(true)
    }
    loadAlerts()

    const unsubscribe = onAlertsChange(() => {
      loadAlerts()
    })
    const unsubSnooze = onSnoozesChange(() => setSnoozeTick((v) => v + 1))
    return () => { unsubscribe(); unsubSnooze() }
  }, [])

  // Re-evaluate snooze expiry periodically so suppressed entries restore silently.
  useEffect(() => {
    const t = window.setInterval(() => setSnoozeTick((v) => v + 1), 15000)
    return () => window.clearInterval(t)
  }, [])

  const contractMap = useMemo(() => {
    const map: Record<string, WatchedContract> = {}
    contracts.forEach((c: WatchedContract) => { map[c.id] = c })
    return map
  }, [contracts])

  const filteredAlerts = useMemo(() => {
    void snoozeTick
    const now = Date.now()
    let filtered = allAlerts.filter((a) => !isAlertSnoozed(a, now))

    if (selectedNetwork !== 'all') {
      filtered = filtered.filter(a => a.network === selectedNetwork)
    }

    if (selectedContract !== 'all') {
      filtered = filtered.filter(a => a.contract_id === selectedContract)
    }

    if (searchHash) {
      const searchLower = searchHash.toLowerCase()
      filtered = filtered.filter(a => 
        a.transaction_hash.toLowerCase().includes(searchLower)
      )
    }

    filtered.sort((a, b) => 
      sortOrder === 'desc' ? b.timestamp - a.timestamp : a.timestamp - b.timestamp
    )

    return filtered
  }, [allAlerts, selectedNetwork, selectedContract, searchHash, sortOrder])

  const networkCounts = useMemo(() => selectAlertCountsByNetwork(allAlerts), [allAlerts])
  const lastAlertTimes = useMemo(() => selectLastAlertTimes(allAlerts), [allAlerts])
  // rule-type selector is available for aggregate views; keep selector module as source of truth.
  useMemo(() => selectAlertCountsByRuleType(allAlerts), [allAlerts])

  const networks = useMemo(() => {
    const nets = Object.keys(networkCounts) as Network[]
    return ['all', ...nets] as const
  }, [networkCounts])

  const contractOptions = useMemo(() => {
    return ['all', ...Object.keys(lastAlertTimes)]
  }, [lastAlertTimes])

  // Keyboard traversal for feed rows (#834). Rows keep a stable key, so focus can
  // follow the same alert when live updates insert or reorder entries.
  const feedRef = useRef<HTMLDivElement>(null)
  const focusedRowKeyRef = useRef<string | null>(null)
  const feedHasFocusRef = useRef(false)
  const feedRowKeys = useMemo(() => filteredAlerts.map(alertRowKey), [filteredAlerts])

  useEffect(() => {
    const feed = feedRef.current
    if (!feed || !feedHasFocusRef.current || feed.contains(document.activeElement)) return
    if (findFeedIndexByKey(feedRowKeys, focusedRowKeyRef.current) === -1) return
    const row = Array.from(feed.querySelectorAll<HTMLElement>('[data-feed-key]'))
      .find((el) => el.dataset.feedKey === focusedRowKeyRef.current)
    row?.focus()
  }, [feedRowKeys])

  function handleFeedFocus(e: FocusEvent<HTMLDivElement>) {
    feedHasFocusRef.current = true
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-feed-key]')
    if (row?.dataset.feedKey) focusedRowKeyRef.current = row.dataset.feedKey
  }

  function handleFeedBlur(e: FocusEvent<HTMLDivElement>) {
    // Removing a focused row does not move focus inside the feed, so keep the flag set
    // in that case and restore focus to the same row on the next update.
    const next = e.relatedTarget as Node | null
    if (next && feedRef.current?.contains(next)) return
    if (next) feedHasFocusRef.current = false
  }

  function handleFeedKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const feed = feedRef.current
    if (!feed) return
    if (e.key === 'Escape') {
      e.preventDefault()
      feed.focus()
      return
    }
    const rows = Array.from(feed.querySelectorAll<HTMLElement>('[data-feed-key]'))
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-feed-key]')
    const next = getNextFeedIndex(row ? rows.indexOf(row) : -1, e.key, rows.length)
    if (next === null) return
    e.preventDefault()
    rows[next]?.focus()
    rows[next]?.scrollIntoView({ block: 'nearest' })
  }

  if (!mounted) return null

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Global Alert Feed</h1>
          <p className="text-sm text-zinc-500 mt-1">View alerts across all registered contracts</p>
        </div>
        {filteredAlerts.length > 0 && (
          <button
            onClick={() => exportAlertHistoryCSV(filteredAlerts, contractMap)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
            title="Export filtered alerts as CSV"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Export CSV
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
        {/* Search by transaction hash */}
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <label htmlFor="hash-search" className="sr-only">Search by transaction hash</label>
            <input
              id="hash-search"
              type="text"
              placeholder="Search by transaction hash..."
              value={searchHash}
              onChange={(e) => setSearchHash(e.target.value)}
              className="w-full px-4 py-2.5 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
          </div>

          {/* Network filter */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <label htmlFor="network-filter" className="text-sm text-zinc-400 whitespace-nowrap">Network:</label>
            <select
              id="network-filter"
              value={selectedNetwork}
              onChange={(e) => setSelectedNetwork(e.target.value as Network | 'all')}
              className="w-full sm:w-auto px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            >
              {networks.map((net) => (
                <option key={net} value={net}>
                  {net === 'all' ? 'All Networks' : net.charAt(0).toUpperCase() + net.slice(1)}
                </option>
              ))}
            </select>
          </div>

          {/* Contract filter */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <label htmlFor="contract-filter" className="text-sm text-zinc-400 whitespace-nowrap">Contract:</label>
            <select
              id="contract-filter"
              value={selectedContract}
              onChange={(e) => setSelectedContract(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent sm:max-w-xs"
            >
              {contractOptions.map((id) => (
                <option key={id} value={id}>
                  {id === 'all' ? 'All Contracts' : contractMap[id]?.label || truncateId(id, 12)}
                </option>
              ))}
            </select>
          </div>

          {/* Sort order */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <label htmlFor="sort-order" className="text-sm text-zinc-400 whitespace-nowrap">Sort:</label>
            <select
              id="sort-order"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'desc' | 'asc')}
              className="w-full sm:w-auto px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            >
              <option value="desc">Newest First</option>
              <option value="asc">Oldest First</option>
            </select>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2">
          <div className="bg-zinc-800 rounded-lg p-3">
            <p className="text-2xl font-bold text-zinc-100">{allAlerts.length}</p>
            <p className="text-xs text-zinc-500">Total Alerts</p>
          </div>
          <div className="bg-zinc-800 rounded-lg p-3">
            <p className="text-2xl font-bold text-zinc-100">{filteredAlerts.length}</p>
            <p className="text-xs text-zinc-500">Filtered</p>
          </div>
          <div className="bg-zinc-800 rounded-lg p-3">
            <p className="text-2xl font-bold text-zinc-100">{Object.keys(lastAlertTimes).length}</p>
            <p className="text-xs text-zinc-500">Contracts</p>
          </div>
          <div className="bg-zinc-800 rounded-lg p-3">
            <p className="text-2xl font-bold text-zinc-100">{Object.keys(networkCounts).length}</p>
            <p className="text-xs text-zinc-500">Networks</p>
          </div>
        </div>
      </div>

      {/* Alert Feed */}
      {filteredAlerts.length === 0 ? (
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="text-center space-y-4 max-w-sm">
            <div className="flex justify-center">
              <svg className="w-16 h-16 text-zinc-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-zinc-100">No alerts found</h2>
            <p className="text-sm text-zinc-400">
              {searchHash ? 'Try a different transaction hash' : 'No alerts match your filters'}
            </p>
          </div>
        </div>
      ) : (
        <div
          ref={feedRef}
          tabIndex={-1}
          role="group"
          aria-label="Alert feed. Use arrow keys to move between alerts, Enter to open."
          onKeyDown={handleFeedKeyDown}
          onFocus={handleFeedFocus}
          onBlur={handleFeedBlur}
          className="space-y-4 focus:outline-none"
        >
          {filteredAlerts.map((alert) => {
            const contract = contractMap[alert.contract_id]
            const network = alert.network as Network
            return (
              <Link
                key={alertRowKey(alert)}
                data-feed-key={alertRowKey(alert)}
                href={`/contracts/${contract?.id || alert.contract_id}`}
                className="block bg-zinc-900 border border-zinc-800 rounded-xl p-4 sm:p-5 hover:border-zinc-600 hover:bg-zinc-800/50 transition-colors overflow-hidden"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0">
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-zinc-800 flex items-center justify-center">
                      <NetworkBadge network={network} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium text-zinc-100 truncate max-w-full">
                          {contract?.label || truncateId(alert.contract_id, 12)}
                        </p>
                        <NetworkBadge network={network} />
                      </div>
                      <p className="text-xs text-zinc-500 font-mono break-all sm:break-normal sm:truncate">
                        {alert.transaction_hash}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-row sm:items-end sm:gap-4 w-full sm:w-auto text-xs sm:text-sm">
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-wide text-zinc-500 sm:hidden">Rule</p>
                      <p className="font-mono text-zinc-300 break-words">{alert.rule_triggered}</p>
                      {alert.amount !== undefined && (
                        <p className="text-xs text-indigo-400">
                          {formatAmountValue(alert.amount)} XLM
                        </p>
                      )}
                    </div>
                    <div className="min-w-0 sm:text-right">
                      <p className="text-[11px] uppercase tracking-wide text-zinc-500 sm:hidden">Time</p>
                      <p className="text-zinc-300">{formatDate(alert.timestamp)}</p>
                      <p className="text-xs text-zinc-500">
                        {new Date(alert.timestamp).toLocaleTimeString()}
                      </p>
                    </div>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      )}

      {/* Pagination would go here for large datasets */}
    </div>
  )
}

/** Stable identity for a feed row, used for React keys and focus restoration. */
function alertRowKey(alert: AlertPayload): string {
  return `${alert.transaction_hash}-${alert.timestamp}-${alert.rule_triggered}`
}

function loadAllAlerts(): AlertPayload[] {
  if (typeof window === 'undefined') return []
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.ALERTS) ?? '[]')
  } catch {
    return []
  }
}
}
