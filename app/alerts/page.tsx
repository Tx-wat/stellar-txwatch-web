'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { useContracts } from '@/hooks/useContracts'
import { onAlertsChange } from '@/lib/storage'
import { WatchedContract, AlertPayload, Network } from '@/types'
import { formatDate } from '@/lib/format'
import { formatAmountValue } from '@/lib/formatAmount'
import { truncateId } from '@/lib/stellar'
import NetworkBadge from '@/components/NetworkBadge'
import { STORAGE_KEYS } from '@/lib/storageKeys'

type DeliveryStatus = 'delivered' | 'retrying' | 'failed' | 'unknown'

const DELIVERY_STATUS_OPTIONS: DeliveryStatus[] = ['delivered', 'retrying', 'failed', 'unknown']

const DELIVERY_STATUS_STYLES: Record<DeliveryStatus, string> = {
  delivered: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  retrying: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  failed: 'bg-red-500/10 text-red-400 border-red-500/30',
  unknown: 'bg-zinc-700/40 text-zinc-400 border-zinc-600',
}

const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  delivered: 'Delivered',
  retrying: 'Retrying',
  failed: 'Failed',
  unknown: 'Unknown',
}

type SortKey = 'timestamp' | 'status'

/** Normalizes a raw delivery status value, falling back to unknown for legacy alerts. */
function normalizeDeliveryStatus(alert: AlertPayload): DeliveryStatus {
  const raw = alert.delivery_status
  if (raw === 'delivered' || raw === 'retrying' || raw === 'failed') return raw
  return 'unknown'
}

/** Formats the age since the last delivery attempt, or null when unavailable. */
function formatLastAttemptAge(lastAttempt: number | undefined): string | null {
  if (lastAttempt === undefined || lastAttempt === null) return null
  const diffMs = Date.now() - lastAttempt
  if (!Number.isFinite(diffMs)) return null
  const absMs = Math.max(0, diffMs)
  const seconds = Math.floor(absMs / 1000)
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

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
  const [selectedStatuses, setSelectedStatuses] = useState<DeliveryStatus[]>([])
  const [sortKey, setSortKey] = useState<SortKey>('timestamp')
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc')
  const [searchScope, setSearchScope] = useState<'hash' | 'memo'>('hash')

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

    return () => unsubscribe()
  }, [])

  const contractMap = useMemo(() => {
    const map: Record<string, WatchedContract> = {}
    contracts.forEach((c: WatchedContract) => { map[c.id] = c })
    return map
  }, [contracts])

  const filteredAlerts = useMemo(() => {
    let filtered = [...allAlerts]

    if (selectedNetwork !== 'all') {
      filtered = filtered.filter(a => a.network === selectedNetwork)
    }

    if (selectedContract !== 'all') {
      filtered = filtered.filter(a => a.contract_id === selectedContract)
    }

    if (selectedStatuses.length > 0) {
      filtered = filtered.filter(a => selectedStatuses.includes(normalizeDeliveryStatus(a)))
    }

    if (searchHash) {
      const searchLower = searchHash.toLowerCase()
      if (searchScope === 'memo') {
        filtered = filtered.filter(a =>
          typeof a.memo === 'string' && a.memo.toLowerCase().includes(searchLower)
        )
      } else {
        filtered = filtered.filter(a =>
          a.transaction_hash.toLowerCase().includes(searchLower)
        )
      }
    }

    filtered.sort((a, b) => {
      if (sortKey === 'status') {
        const statusA = normalizeDeliveryStatus(a)
        const statusB = normalizeDeliveryStatus(b)
        const cmp = statusA.localeCompare(statusB)
        if (cmp !== 0) return sortOrder === 'desc' ? -cmp : cmp
      }
      return sortOrder === 'desc' ? b.timestamp - a.timestamp : a.timestamp - b.timestamp
    })

    return filtered
  }, [allAlerts, selectedNetwork, selectedContract, selectedStatuses, searchHash, searchScope, sortKey, sortOrder])

  const networks = useMemo(() => {
    const nets = new Set(allAlerts.map(a => a.network as Network))
    return ['all', ...Array.from(nets)] as const
  }, [allAlerts])

  const contractOptions = useMemo(() => {
    const contractsWithAlerts = new Set(allAlerts.map(a => a.contract_id))
    return ['all', ...Array.from(contractsWithAlerts)]
  }, [allAlerts])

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
        {/* Search by transaction hash or memo */}
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <label htmlFor="hash-search" className="sr-only">
              {searchScope === 'memo' ? 'Search by memo' : 'Search by transaction hash'}
            </label>
            <input
              id="hash-search"
              type="text"
              placeholder={searchScope === 'memo' ? 'Search by memo...' : 'Search by transaction hash...'}
              value={searchHash}
              onChange={(e) => setSearchHash(e.target.value)}
              className="w-full px-4 py-2.5 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
          </div>

          {/* Search scope toggle */}
          <div className="flex items-center gap-2">
            <label htmlFor="search-scope" className="text-sm text-zinc-400">Scope:</label>
            <select
              id="search-scope"
              value={searchScope}
              onChange={(e) => setSearchScope(e.target.value as 'hash' | 'memo')}
              className="px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            >
              <option value="hash">Transaction Hash</option>
              <option value="memo">Memo</option>
            </select>
          </div>

          {/* Network filter */}
          <div className="flex items-center gap-2">
            <label htmlFor="network-filter" className="text-sm text-zinc-400">Network:</label>
            <select
              id="network-filter"
              value={selectedNetwork}
              onChange={(e) => setSelectedNetwork(e.target.value as Network | 'all')}
              className="px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            >
              {networks.map((net) => (
                <option key={net} value={net}>
                  {net === 'all' ? 'All Networks' : net.charAt(0).toUpperCase() + net.slice(1)}
                </option>
              ))}
            </select>
          </div>

          {/* Contract filter */}
          <div className="flex items-center gap-2">
            <label htmlFor="contract-filter" className="text-sm text-zinc-400">Contract:</label>
            <select
              id="contract-filter"
              value={selectedContract}
              onChange={(e) => setSelectedContract(e.target.value)}
              className="px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent max-w-xs"
            >
              {contractOptions.map((id) => (
                <option key={id} value={id}>
                  {id === 'all' ? 'All Contracts' : contractMap[id]?.label || truncateId(id, 12)}
                </option>
              ))}
            </select>
          </div>

          {/* Sort key */}
          <div className="flex items-center gap-2">
            <label htmlFor="sort-key" className="text-sm text-zinc-400">Sort by:</label>
            <select
              id="sort-key"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
              className="px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            >
              <option value="timestamp">Time</option>
              <option value="status">Delivery Status</option>
            </select>
          </div>

          {/* Sort order */}
          <div className="flex items-center gap-2">
            <label htmlFor="sort-order" className="text-sm text-zinc-400">Sort:</label>
            <select
              id="sort-order"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as 'desc' | 'asc')}
              className="px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            >
              <option value="desc">Newest First</option>
              <option value="asc">Oldest First</option>
            </select>
          </div>
        </div>

        {/* Delivery status filter (multi-select) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-zinc-400">Delivery Status:</span>
          {DELIVERY_STATUS_OPTIONS.map((status) => {
            const active = selectedStatuses.includes(status)
            return (
              <button
                key={status}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  setSelectedStatuses((prev) =>
                    prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status]
                  )
                }
                className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
                  active
                    ? DELIVERY_STATUS_STYLES[status]
                    : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:border-zinc-500'
                }`}
              >
                {DELIVERY_STATUS_LABELS[status]}
              </button>
            )
          })}
          {selectedStatuses.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedStatuses([])}
              className="text-xs text-zinc-500 hover:text-zinc-300 underline"
            >
              Clear
            </button>
          )}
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
            <p className="text-2xl font-bold text-zinc-100">{new Set(allAlerts.map(a => a.contract_id)).size}</p>
            <p className="text-xs text-zinc-500">Contracts</p>
          </div>
          <div className="bg-zinc-800 rounded-lg p-3">
            <p className="text-2xl font-bold text-zinc-100">{new Set(allAlerts.map(a => a.network)).size}</p>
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
              {searchHash
                ? searchScope === 'memo'
                  ? 'Try a different memo'
                  : 'Try a different transaction hash'
                : 'No alerts match your filters'}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredAlerts.map((alert) => {
            const contract = contractMap[alert.contract_id]
            const network = alert.network as Network
            const deliveryStatus = normalizeDeliveryStatus(alert)
            const lastAttemptAge = formatLastAttemptAge(alert.delivery_last_attempt)
            return (
              <Link
                key={alert.transaction_hash}
                href={`/contracts/${contract?.id || alert.contract_id}`}
                className="block bg-zinc-900 border border-zinc-800 rounded-xl p-5 hover:border-zinc-600 hover:bg-zinc-800/50 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-zinc-800 flex items-center justify-center">
                      <NetworkBadge network={network} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium text-zinc-100 truncate">
                          {contract?.label || truncateId(alert.contract_id, 12)}
                        </p>
                        <NetworkBadge network={network} />
                        <span
                          data-testid="delivery-status-badge"
                          data-status={deliveryStatus}
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-medium ${DELIVERY_STATUS_STYLES[deliveryStatus]}`}
                        >
                          {DELIVERY_STATUS_LABELS[deliveryStatus]}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 truncate font-mono">
                        {alert.transaction_hash}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                        <span data-testid="delivery-retry-count">
                          Retries: {alert.delivery_retry_count !== undefined ? alert.delivery_retry_count : '—'}
                        </span>
                        <span data-testid="delivery-last-attempt-age">
                          Last attempt: {lastAttemptAge ?? '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col sm:items-end sm:flex-row gap-2 w-full sm:w-auto">
                    <div className="text-right">
                      <p className="text-sm font-mono text-zinc-300">{alert.rule_triggered}</p>
                      {alert.amount !== undefined && (
                        <p className="text-xs text-indigo-400">
                          {formatAmountValue(alert.amount)} XLM
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-zinc-300">{formatDate(alert.timestamp)}</p>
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

function loadAllAlerts(): AlertPayload[] {
  if (typeof window === 'undefined') return []
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.ALERTS) ?? '[]')
  } catch {
    return []
  }
}
