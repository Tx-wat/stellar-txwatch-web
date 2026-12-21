'use client'

import { useEffect, useState, useMemo } from 'react'
import Link from 'next/link'
import { useContracts } from '@/hooks/useContracts'
import { getAllAlerts, onAlertsChange } from '@/lib/storage'
import { selectAlertCountsByNetwork, selectAlertCountsByRuleType, selectLastAlertTimes } from '@/lib/alertSelectors'
import { WatchedContract, AlertPayload, Network } from '@/types'
import { formatDate, formatRelativeTime } from '@/lib/format'
import { useTimezoneOptional } from '@/components/TimezoneProvider'
import { formatAmountValue } from '@/lib/formatAmount'
import { truncateId } from '@/lib/stellar'
import NetworkBadge from '@/components/NetworkBadge'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import {
  ALERT_CSV_COLUMNS,
  DEFAULT_ALERT_CSV_COLUMN_IDS,
  downloadAlertCsv,
  type AlertCsvColumnId,
} from '@/lib/alertCsv'

function loadSavedCsvColumns(): AlertCsvColumnId[] {
  if (typeof window === 'undefined') return [...DEFAULT_ALERT_CSV_COLUMN_IDS]
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.ALERTS_CSV_COLUMNS)
    if (!raw) return [...DEFAULT_ALERT_CSV_COLUMN_IDS]
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return [...DEFAULT_ALERT_CSV_COLUMN_IDS]
    const valid = parsed.filter((id): id is AlertCsvColumnId =>
      ALERT_CSV_COLUMNS.some((c) => c.id === id),
    )
    return valid.length > 0 ? valid : [...DEFAULT_ALERT_CSV_COLUMN_IDS]
  } catch {
    return [...DEFAULT_ALERT_CSV_COLUMN_IDS]
  }
}

export default function GlobalAlertsPage() {
  const { contracts } = useContracts()
  const [allAlerts, setAllAlerts] = useState<AlertPayload[]>([])
  const [feed, setFeed] = useState<AlertFeedState>({ status: 'loading' })
  const [reloadTick, setReloadTick] = useState(0)
  const [searchHash, setSearchHash] = useState('')
  const [selectedNetwork, setSelectedNetwork] = useState<Network | 'all'>('all')
  const [selectedContract, setSelectedContract] = useState<string>('all')
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc')
  const [showCsvColumns, setShowCsvColumns] = useState(false)
  const [csvColumns, setCsvColumns] = useState<AlertCsvColumnId[]>(() => loadSavedCsvColumns())
  // Feed timestamps follow the app-wide UTC/local toggle so they agree with
  // detail and log surfaces. Falls back to local formatting outside the provider.
  const tz = useTimezoneOptional()
  const tzMode = tz?.mode ?? 'local'
  const formatAlertDate = tz?.formatDate ?? formatDate
  const formatAlertTime = (timestamp: number): string =>
    tzMode === 'utc'
      ? new Date(timestamp).toLocaleTimeString('en-US', { timeZone: 'UTC' }) + ' UTC'
      : new Date(timestamp).toLocaleTimeString()

  const toggleCsvColumn = (id: AlertCsvColumnId) => {
    setCsvColumns((prev) => {
      const next = prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
      const safe = next.length > 0 ? next : prev
      try { window.localStorage.setItem(STORAGE_KEYS.ALERTS_CSV_COLUMNS, JSON.stringify(safe)) } catch {}
      return safe
    })
  }

  const [snoozeTick, setSnoozeTick] = useState(0)
  useEffect(() => {
    const loadAlerts = () => {
      // Storage reports read failures through the logger; collect those for this load only.
      const errorClasses: AlertFeedErrorClass[] = []
      const stop = onStorageError((ctx) => {
        const cls = classifyAlertStorageError(ctx)
        if (cls) errorClasses.push(cls)
      })
      try {
        setAllAlerts(getAllAlerts())
        setFeed({ status: 'loaded', errorClass: summarizeErrorClasses(errorClasses) })
      } catch {
        setAllAlerts([])
        setFeed({ status: 'loaded', errorClass: 'transient' })
      } finally {
        stop()
      }
    }
    loadAlerts()

    const unsubscribe = onAlertsChange(() => {
      loadAlerts()
    })
    const unsubSnooze = onSnoozesChange(() => setSnoozeTick((v) => v + 1))
    return () => { unsubscribe(); unsubSnooze() }
  }, [reloadTick])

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

  if (feed.status === 'loading') {
    return (
      <div className="space-y-8" data-testid="alerts-feed-loading" aria-busy="true">
        <div className="space-y-2">
          <div className="h-7 w-56 rounded bg-zinc-800 animate-pulse" />
          <div className="h-4 w-80 max-w-full rounded bg-zinc-800/70 animate-pulse" />
        </div>
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 rounded-xl border border-zinc-800 bg-zinc-900 animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  // Unreadable or unavailable storage replaces the empty-state message: "no alerts" would be misleading.
  const suppressEmptyState = feed.errorClass === 'unreadable' || feed.errorClass === 'transient'

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Global Alert Feed</h1>
          <p className="text-sm text-zinc-500 mt-1">View alerts across all registered contracts</p>
        </div>
        {filteredAlerts.length > 0 && (
          <div className="relative">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowCsvColumns((v) => !v)}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
                title="Configure CSV columns"
                aria-expanded={showCsvColumns}
                aria-haspopup="menu"
              >
                Columns
              </button>
              <button
                onClick={() => {
                  const selectedContractId = selectedContract === 'all' ? undefined : selectedContract
                  const contract = selectedContractId ? contractMap[selectedContractId] : undefined
                  downloadAlertCsv(filteredAlerts, { contractMap }, csvColumns, {
                    network: selectedNetwork === 'all' ? undefined : selectedNetwork,
                    contractLabel: contract?.label,
                    contractId: selectedContractId,
                  })
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
                title="Export filtered alerts as CSV"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Export CSV
              </button>
            </div>
            {showCsvColumns && (
              <div className="absolute right-0 mt-2 w-64 rounded-lg border border-zinc-700 bg-zinc-900 p-3 shadow-xl z-20">
                <p className="text-xs font-medium text-zinc-400 mb-2">CSV columns</p>
                <div className="space-y-1 max-h-64 overflow-auto">
                  {ALERT_CSV_COLUMNS.map((col) => (
                    <label key={col.id} className="flex items-center gap-2 text-sm text-zinc-300">
                      <input
                        type="checkbox"
                        checked={csvColumns.includes(col.id)}
                        onChange={() => toggleCsvColumn(col.id)}
                        className="rounded border-zinc-600 bg-zinc-800 text-indigo-500"
                      />
                      <span>{col.label}</span>
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-zinc-500">Selection is saved for next time.</p>
              </div>
            )}
          </div>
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

      {feed.errorClass && (
        <AlertFeedErrorBanner errorClass={feed.errorClass} onRetry={() => setReloadTick((v) => v + 1)} />
      )}

      {/* Alert Feed */}
      {filteredAlerts.length === 0 && !suppressEmptyState ? (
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
        <div className="space-y-4">
          {filteredAlerts.map((alert) => {
            const contract = contractMap[alert.contract_id]
            const network = alert.network as Network
            return (
              <Link
                key={`${alert.transaction_hash}-${alert.timestamp}-${alert.rule_triggered}`}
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
                      <p className="text-zinc-300" title={tz?.isoString(alert.timestamp) ?? new Date(alert.timestamp).toISOString()}>
                        {formatAlertDate(alert.timestamp)}
                      </p>
                      <p className="text-xs text-zinc-500">
                        {formatAlertTime(alert.timestamp)}
                        <span className="text-zinc-600"> · {formatRelativeTime(alert.timestamp)}</span>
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

function AlertFeedErrorBanner({
  errorClass,
  onRetry,
}: {
  errorClass: AlertFeedErrorClass
  onRetry: () => void
}) {
  const copy = ALERT_FEED_ERROR_COPY[errorClass]
  const actionClass =
    'self-start sm:self-auto inline-flex items-center px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-200 transition-colors'
  return (
    <div
      role="alert"
      data-testid="alerts-feed-error"
      data-error-class={errorClass}
      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-amber-700/60 bg-amber-950/30 p-4"
    >
      <div className="space-y-1">
        <p className="font-medium text-amber-200">{copy.title}</p>
        <p className="text-sm text-zinc-400">{copy.body}</p>
      </div>
      {copy.action === 'retry' ? (
        <button type="button" onClick={onRetry} className={actionClass}>
          Retry
        </button>
      ) : (
        <Link href="/settings#storage" className={actionClass}>
          Open storage diagnostics
        </Link>
      )}
    </div>
  )
}
