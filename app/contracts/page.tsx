'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { WatchedContract, Network } from '@/types'
import { getContracts, deleteContract, deleteContracts, saveContract, getTodayAlertCount } from '@/lib/storage'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { importContractsFromCsv, type CsvImportResult } from '@/lib/contractCsv'
import { buildCsv } from '@/lib/csv'
import { useContractListState } from '@/hooks/useContractListState'
import {
  matchesContractStatusFilter,
  parseContractStatusFilter,
  type ContractStatusFilter,
} from '@/lib/contractStatus'
import { useLastAlertTimes } from '@/hooks/useAlerts'
import { useRecentlyViewed } from '@/hooks/useRecentlyViewed'
import { useAllAlertsFeed, useContractFeed } from '@/hooks/useFeedData'
import { selectSeverityMixByContract } from '@/lib/alertSeverity'
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll'
import ContractCard from '@/components/ContractCard'
import ContractListToolbar, { DisplayMode } from '@/components/ContractListToolbar'
import BulkActionBar from '@/components/BulkActionBar'
import { exportSelectedContractsAsBlob, exportShareBundleAsBlob, parseShareBundle, importShareBundle } from '@/lib/exportStorage'
import EmptyState from '@/components/EmptyState'
import NetworkBadge from '@/components/NetworkBadge'

const NETWORK_LABELS: Record<Network, string> = {
  mainnet: 'Mainnet',
  testnet: 'Testnet',
  futurenet: 'Futurenet',
}

const UNGROUPED_KEY = '__ungrouped__'
const UNGROUPED_LABEL = 'Ungrouped'

const CONTRACT_CARD_SELECTOR = '[data-contract-card="true"]'

export function handleContractGridKeyDown(
  event: React.KeyboardEvent<HTMLDivElement>,
  router: ReturnType<typeof useRouter>,
  toggleSelected: (id: string) => void,
  selectRange?: (orderedIds: string[], targetId: string) => void
) {
  const target = event.target as HTMLElement
  const card = target.closest(CONTRACT_CARD_SELECTOR) as HTMLElement | null
  if (!card) return

  const cards = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(CONTRACT_CARD_SELECTOR)
  )
  const index = cards.indexOf(card)
  if (index === -1) return

  switch (event.key) {
    case 'ArrowRight':
    case 'ArrowDown': {
      event.preventDefault()
      const next = cards[index + 1]
      if (next) {
        next.focus()
        const id = next.dataset.contractId
        if (event.shiftKey && id && selectRange) selectRange(cards.map((c) => c.dataset.contractId).filter((x): x is string => Boolean(x)), id)
      }
      break
    }
    case 'ArrowLeft':
    case 'ArrowUp': {
      event.preventDefault()
      const prev = cards[index - 1]
      if (prev) {
        prev.focus()
        const id = prev.dataset.contractId
        if (event.shiftKey && id && selectRange) selectRange(cards.map((c) => c.dataset.contractId).filter((x): x is string => Boolean(x)), id)
      }
      break
    }
    case 'Enter': {
      event.preventDefault()
      const id = card.dataset.contractId
      if (id) router.push(`/contracts/${id}`)
      break
    }
    case ' ': {
      event.preventDefault()
      const id = card.dataset.contractId
      if (id) {
        if (event.shiftKey && selectRange) {
          const orderedIds = cards.map((c) => c.dataset.contractId).filter((x): x is string => Boolean(x))
          selectRange(orderedIds, id)
        } else {
          toggleSelected(id)
        }
      }
      break
    }
    default:
      break
  }
}

export default function ContractsPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { data: allContracts, state: contractsState, refresh: refreshContracts } = useContractFeed()
  const mounted = contractsState !== 'loading'
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const [importResult, setImportResult] = useState<CsvImportResult | null>(null)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const [displayMode, setDisplayMode] = useState<DisplayMode>('grid')
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const lastAlertTimes = useLastAlertTimes()
  // `?filter=` scopes the list to a registration-status bucket (see lib/contractStatus.ts).
  const statusFilter: ContractStatusFilter | null = parseContractStatusFilter(searchParams?.get('filter'))
  const scopedContracts = useMemo(
    () => (statusFilter ? allContracts.filter((c) => matchesContractStatusFilter(c, statusFilter)) : allContracts),
    [allContracts, statusFilter]
  )
  const list = useContractListState(scopedContracts, searchParams?.get('q') ?? '')
  const { recentIds } = useRecentlyViewed()
  const [infiniteScrollEnabled, setInfiniteScrollEnabled] = useState(false)
  const { sentinelRef, visibleCount, hasMore, reset: resetScroll } = useInfiniteScroll({
    total: list.sorted.length,
    pageSize: 12,
    enabled: infiniteScrollEnabled && list.viewMode === 'flat',
  })

  const contractGroups = useMemo(() => {
    const groups = new Map<string, WatchedContract[]>()
    for (const contract of list.filtered) {
      const key = contract.group?.trim() ? contract.group.trim() : UNGROUPED_KEY
      const existing = groups.get(key)
      if (existing) {
        existing.push(contract)
      } else {
        groups.set(key, [contract])
      }
    }
    return Array.from(groups.entries())
      .map(([key, contracts]) => ({
        key,
        label: key === UNGROUPED_KEY ? UNGROUPED_LABEL : key,
        contracts,
      }))
      .sort((a, b) => {
        if (a.key === UNGROUPED_KEY) return 1
        if (b.key === UNGROUPED_KEY) return -1
        return a.label.localeCompare(b.label)
      })
  }, [list.filtered])

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [key]: !prev[key] }
      try {
        const keys = Object.entries(next).filter(([, v]) => v).map(([k]) => k)
        localStorage.setItem(STORAGE_KEYS.CONTRACT_GROUPS_COLLAPSED, JSON.stringify(keys))
      } catch {
        // ignore
      }
      return next
    })
  }

  useEffect(() => {
    document.title = 'Contracts · TxWatch'
    const stored = localStorage.getItem(STORAGE_KEYS.CONTRACT_DISPLAY_MODE)
    if (stored === 'list' || stored === 'grid') {
      setDisplayMode(stored)
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CONTRACT_GROUPS_COLLAPSED)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          const next: Record<string, boolean> = {}
          for (const k of parsed) if (typeof k === 'string') next[k] = true
          setCollapsedGroups(next)
        }
      }
    } catch {
      // ignore
    }
  }, [])

  // Reset infinite scroll when the filtered/sorted dataset changes
  useEffect(() => {
    resetScroll()
  }, [list.search, list.networkFilter, list.sortBy, resetScroll])

  // Check for a recently-created contract id in sessionStorage and highlight it once
  useEffect(() => {
    try {
      const id = sessionStorage.getItem(STORAGE_KEYS.LAST_CREATED_CONTRACT)
      if (id) {
        setHighlightedId(id)
        sessionStorage.removeItem(STORAGE_KEYS.LAST_CREATED_CONTRACT)
        const t = setTimeout(() => setHighlightedId(null), 6000)
        return () => clearTimeout(t)
      }
    } catch {
      // ignore (server-side or storage issues)
    }
  }, [])

  const handleDisplayModeChange = (mode: DisplayMode) => {
    setDisplayMode(mode)
    try {
      localStorage.setItem(STORAGE_KEYS.CONTRACT_DISPLAY_MODE, mode)
    } catch {
      // ignore storage errors
    }
  }

  const handleDensityChange = (mode: 'comfortable' | 'compact') => {
    setDensity(mode)
    try {
      localStorage.setItem('txwatch:contract-list-density', mode)
    } catch {
      // ignore storage errors
    }
  }

  const handleDeleteSelected = () => {
    const selectedIds = Array.from(new Set(list.selectedIds))
    const snapshots = getContracts()
      .filter((contract) => selectedIds.includes(contract.id))
      .map((contract) => ({ contract, alerts: getAlerts(contract.contract_id) }))
    deleteContracts(selectedIds)
    list.clearSelection()
    refreshContracts()
  }

  // Downloads only the selected contracts, in the same format as the full export (#653)
  const handleExportSelected = () => {
    const url = URL.createObjectURL(exportSelectedContractsAsBlob(list.selectedIds))
    const link = document.createElement('a')
    link.href = url
    link.download = 'txwatch-selected-contracts.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleExportBundle = () => {
    const url = URL.createObjectURL(exportShareBundleAsBlob(list.selectedIds))
    const link = document.createElement('a')
    link.href = url
    link.download = 'txwatch-share-bundle.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  const bundleInputRef = useRef<HTMLInputElement>(null)
  const [bundleImportResult, setBundleImportResult] = useState<{ imported: number; skipped: number; invalid: number } | null>(null)

  const handleBundleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      const bundle = parseShareBundle(text)
      const report = importShareBundle(bundle)
      setBundleImportResult({ imported: report.imported, skipped: report.skipped, invalid: report.invalid })
      refreshContracts()
    } catch {
      setBundleImportResult({ imported: 0, skipped: 0, invalid: 1 })
    }
  }

  const handleCsvFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const text = await file.text()
    setImportResult(importContractsFromCsv(text))
    refreshContracts()
  }

  // Downloads the per-row reconciliation report for the last CSV import (#783).
  // Rows are serialized through the shared CSV builder so escaping matches the export paths.
  const handleDownloadImportErrors = () => {
    if (!importResult) return
    const rows = importResult.errors.map((err) => [
      err.line > 0 ? String(err.line) : '',
      err.field ?? '',
      err.message,
      err.suggestion ?? '',
    ])
    const csv = buildCsv(['row', 'field', 'reason', 'suggested_fix'], rows)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'txwatch-import-errors.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  if (!mounted) return null

  const hasAnyContracts = allContracts.length > 0
  // Totals for the footer (#648). Alert count is read on render, so it refreshes with the page.
  const totalRules = allContracts.reduce((sum, contract) => sum + contract.rules.length, 0)
  const todayAlertCount = getTodayAlertCount()
  const hasFilteredContracts = list.filtered.length > 0

  const orderedIds = list.sorted.map((c) => c.id)
  const handleSelectClick = (id: string, shiftKey: boolean) => {
    if (shiftKey) {
      list.selectRange(orderedIds, id)
    } else {
      list.toggleSelected(id)
    }
  }

  const renderCard = (contract: WatchedContract) => {
    const selected = list.selectedIds.includes(contract.id)
    if (displayMode === 'list') {
      const isCompact = density === 'compact'
      return (
        <div
          key={contract.id}
          data-testid="contract-list-row"
          data-density={density}
          className={`relative flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900 hover:border-zinc-600 transition-colors ${
            isCompact ? 'px-3 py-2 min-h-[44px]' : 'px-4 py-3 min-h-[56px]'
          }`}
        >
          <input
            type="checkbox"
            checked={selected}
            onChange={() => {}}
            onClick={(e) => handleSelectClick(contract.id, (e as React.MouseEvent<HTMLInputElement>).shiftKey)}
            aria-label={`Select ${contract.label}`}
            className="h-4 w-4 rounded border-zinc-600 bg-zinc-800 accent-indigo-600 shrink-0"
          />
          <Link
            href={`/contracts/${contract.id}`}
            className={`flex-1 min-w-0 flex items-center gap-3 hover:text-indigo-400 transition-colors ${
              isCompact ? 'py-1' : 'py-0.5'
            }`}
          >
            <span className="font-medium text-sm text-zinc-100 truncate">{contract.label}</span>
            {!isCompact && (
              <span className="text-xs text-zinc-500 font-mono truncate hidden sm:block">
                {contract.contract_id.slice(0, 8)}…{contract.contract_id.slice(-8)}
              </span>
            )}
            <span className="ml-auto shrink-0">
              <NetworkBadge network={contract.network} />
            </span>
          </Link>
        </div>
      )
    }
    return (
      <div
        key={contract.id}
        className="relative focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50 rounded-xl"
        data-contract-card="true"
        data-contract-id={contract.id}
        tabIndex={0}
        aria-label={`${contract.label} contract card. Use arrow keys to navigate, Enter to open, Space to select.`}
      >
        <ContractCard
          contract={contract}
          lastAlertTime={lastAlertTimes[contract.contract_id]}
          highlight={highlightedId === contract.id}
          searchQuery={list.search}
        />
        <input
          type="checkbox"
          checked={selected}
          onChange={() => {}}
          onClick={(e) => handleSelectClick(contract.id, (e as React.MouseEvent<HTMLInputElement>).shiftKey)}
          aria-label={`Select ${contract.label}`}
          className="absolute bottom-3 right-3 h-4 w-4 rounded border-zinc-600 bg-zinc-800 accent-indigo-600"
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {statusFilter && (
        <div className="flex items-center gap-2 text-sm text-zinc-400">
          <span>Showing: <span className="text-zinc-200">{statusFilter}</span></span>
          <Link href="/contracts" className="text-indigo-400 hover:text-indigo-300">Clear</Link>
        </div>
      )}
      <ContractListToolbar
        search={list.search}
        onSearchChange={list.setSearch}
        networkFilters={list.networkFilters}
        onNetworkFilterToggle={list.toggleNetworkFilter}
        networkCounts={list.networkCounts}
        sortBy={list.sortBy}
        onSortChange={list.setSortBy}
        viewMode={list.viewMode}
        onViewModeChange={list.setViewMode}
        displayMode={displayMode}
        onDisplayModeChange={handleDisplayModeChange}
        density={density}
        onDensityChange={handleDensityChange}
        hasAnyContracts={hasAnyContracts}
        resultCount={list.filtered.length}
        allVisibleSelected={list.allVisibleSelected}
        onToggleSelectAll={list.toggleSelectAllVisible}
      />

      <div className="flex justify-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={handleCsvFile}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
        <input
          ref={bundleInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleBundleFile}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
        <button
          type="button"
          onClick={() => bundleInputRef.current?.click()}
          className="inline-flex items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-600"
        >
          Import bundle
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Import CSV
        </button>
      </div>

      {bundleImportResult && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm">
          <div className="flex items-start justify-between gap-3">
            <p className="font-medium text-zinc-100">
              Bundle import: {bundleImportResult.imported} imported, {bundleImportResult.skipped} skipped, {bundleImportResult.invalid} invalid
            </p>
            <button
              type="button"
              onClick={() => setBundleImportResult(null)}
              className="text-zinc-500 hover:text-zinc-300"
              aria-label="Dismiss bundle import summary"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {importResult && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-medium text-zinc-100">Import reconciliation</p>
              <p className="mt-1 text-xs text-zinc-400">
                {importResult.imported} accepted · {importResult.duplicated ?? 0} duplicated ·{' '}
                {importResult.errors.length} rejected
              </p>
            </div>
            <div className="flex items-center gap-2">
              {importResult.errors.length > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadImportErrors}
                  className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-600"
                >
                  Download errors
                </button>
              )}
              <button
                type="button"
                onClick={() => setImportResult(null)}
                className="text-zinc-500 hover:text-zinc-300"
                aria-label="Dismiss import summary"
              >
                ✕
              </button>
            </div>
          </div>
          {importResult.errors.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-red-400">
              {importResult.errors.map((err, i) => (
                <li key={i}>
                  {err.line > 0 ? `Row ${err.line}: ` : ''}
                  {err.field ? `${err.field} — ` : ''}
                  {err.message}
                  {err.suggestion ? ` (fix: ${err.suggestion})` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {hasFilteredContracts && (
        <BulkActionBar
          selectedCount={list.selectedIds.length}
          allVisibleSelected={list.allVisibleSelected}
          onToggleSelectAll={list.toggleSelectAllVisible}
          onExportSelected={handleExportSelected}
          onExportBundle={handleExportBundle}
          onClearSelection={list.clearSelection}
          onDeleteSelected={handleDeleteSelected}
        />
      )}

      {undoBatch && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-4 bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 shadow-lg"
        >
          <p className="text-sm text-zinc-300">
            Deleted{' '}
            <span className="text-zinc-100 font-medium">
              {undoBatch.members.length === 1
                ? undoBatch.members[0].contract.label
                : `${undoBatch.members.length} contracts`}
            </span>
          </p>
          <button
            type="button"
            onClick={handleUndoBatch}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={() => setUndoBatch(null)}
            className="text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label="Dismiss"
          >
            ×
          </button>
        </div>
      )}

      {/* Recently Viewed section — shown when there are contracts and the user
          has visited at least one detail page this session */}
      {hasAnyContracts && recentIds.length > 0 && !list.search && list.networkFilter === 'all' && (() => {
        const recentContracts = recentIds
          .map((id) => allContracts.find((c) => c.id === id))
          .filter((c): c is WatchedContract => c !== undefined)
        if (recentContracts.length === 0) return null
        return (
          <section aria-label="Recently viewed contracts">
            <h2 className="text-sm font-medium text-zinc-500 mb-3 flex items-center gap-2">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Recently Viewed
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {recentContracts.map((contract) => (
                <ContractCard
                  key={contract.id}
                  contract={contract}
                  lastAlertTime={lastAlertTimes[contract.contract_id]}
                />
              ))}
            </div>
          </section>
        )
      })()}

      {!hasAnyContracts ? (
        <EmptyState
          title="No contracts yet"
          description="Add a contract to start monitoring its activity, or import a CSV to register many at once."
          shortcutHint={NEW_CONTRACT_SHORTCUT_LABEL}
          action={
            <Link
              href="/contracts/new"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
            >
              Add Contract
            </Link>
          }
          quickStart
        />
      ) : !hasFilteredContracts ? (
        <EmptyState
          title={list.search.trim() ? 'No contracts match your search' : 'No contracts found'}
          description="No contracts match the active search or network filter. Try clearing the search or selecting a different network."
          title={search.trim() ? 'No contracts match your search' : 'No contracts found'}
          description={
            search.trim()
              ? `No contracts match "${search.trim()}" with the current network filter. Clear the search to see more.`
              : 'No contracts match the active network filter. Try selecting a different network.'
          }
          action={
            <button
              onClick={list.clearFilters}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
            >
              Clear Filters
            </button>
          }
        />
      ) : list.viewMode === 'grouped' ? (
        <div className="space-y-8">
          {(Object.entries(NETWORK_LABELS) as [Network, string][]).map(([network, label]) => {
            const networkContracts = list.grouped[network]
            if (networkContracts.length === 0) return null
            const key = `network:${network}`
            const collapsed = !!collapsedGroups[key]
            return (
              <section key={network}>
                <h2 className="text-lg font-semibold text-zinc-300 mb-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleGroup(key)}
                    aria-expanded={!collapsed}
                    aria-controls={`group-section-${key}`}
                    className="flex items-center gap-2 text-left hover:text-zinc-100"
                  >
                    <span aria-hidden="true" className={`inline-block transition-transform ${collapsed ? '-rotate-90' : ''}`}>▾</span>
                    {label}
                    <span className="text-sm font-normal text-zinc-500">({networkContracts.length})</span>
                  </button>
                </h2>
                {!collapsed && (
                  <div
                    id={`group-section-${key}`}
                    className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
                    onKeyDown={(e) => handleContractGridKeyDown(e, router, list.toggleSelected, list.selectRange)}
                  >
                    {networkContracts.map(renderCard)}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      ) : contractGroups.length > 0 && contractGroups.some((g) => g.key !== UNGROUPED_KEY) ? (
        <div className="space-y-8">
          {contractGroups.map((group) => {
            const collapsed = !!collapsedGroups[group.key]
            return (
              <section key={group.key}>
                <h2 className="text-lg font-semibold text-zinc-300 mb-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.key)}
                    aria-expanded={!collapsed}
                    aria-controls={`group-section-${group.key}`}
                    className="flex items-center gap-2 text-left hover:text-zinc-100"
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block transition-transform ${collapsed ? '-rotate-90' : ''}`}
                    >
                      ▾
                    </span>
                    {group.label}
                    <span className="text-sm font-normal text-zinc-500">({group.contracts.length})</span>
                  </button>
                </h2>
                {!collapsed && (
                  <div
                    id={`group-section-${group.key}`}
                    className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
                    onKeyDown={(e) => handleContractGridKeyDown(e, router, list.toggleSelected, list.selectRange)}
                  >
                    {group.contracts.map(renderCard)}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      ) : (
        <>
          <div
            className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4"
            onKeyDown={(e) => handleContractGridKeyDown(e, router, list.toggleSelected, list.selectRange)}
          >
            {list.paginated.map(renderCard)}
          </div>

          {infiniteScrollEnabled ? (
            <>
              {hasMore && (
                <div ref={sentinelRef} className="flex justify-center py-6">
                  <span className="inline-flex items-center gap-2 text-sm text-zinc-500">
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    Loading more…
                  </span>
                </div>
              )}
              {!hasMore && list.sorted.length > 12 && (
                <p className="text-center text-xs text-zinc-600 py-4">
                  All {list.sorted.length} contracts loaded
                </p>
              )}
              {/* Off-screen sentinel so the observer still fires even when spinner is not visible */}
              {!hasMore && <div ref={sentinelRef} aria-hidden="true" />}
            </>
          ) : (
            list.totalPages > 1 && (
              <div className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-300">
                <span>Page {list.page} of {list.totalPages}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => list.setPage(list.page - 1)}
                    disabled={list.page === 1}
                    className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => list.setPage(Math.min(list.totalPages, list.page + 1))}
                    disabled={list.page === list.totalPages}
                    className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm font-medium text-zinc-200 hover:border-zinc-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )
          )}
        </>
      )}

      {hasAnyContracts && (
        <footer className="flex flex-wrap gap-x-6 gap-y-1 border-t border-zinc-800 pt-4 text-sm text-zinc-400">
          <span>{allContracts.length} {allContracts.length === 1 ? 'contract' : 'contracts'}</span>
          <span>{totalRules} {totalRules === 1 ? 'rule' : 'rules'}</span>
          <span>{todayAlertCount} {todayAlertCount === 1 ? 'alert' : 'alerts'} today</span>
        </footer>
      )}
    </div>
  )
}
