import Link from 'next/link'
import { NetworkFilter, SortOption, ViewMode } from '@/hooks/useContractListState'
import { Network } from '@/types'

const NETWORK_FILTERS: { value: Network; label: string }[] = [
  { value: 'mainnet', label: 'Mainnet' },
  { value: 'testnet', label: 'Testnet' },
  { value: 'futurenet', label: 'Futurenet' },
]

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'label-asc', label: 'Label A–Z' },
  { value: 'label-desc', label: 'Label Z–A' },
  { value: 'rule-count-desc', label: 'Rule Count' },
  { value: 'last-alert', label: 'Last Alert' },
  { value: 'severity-mix', label: 'Alert Severity' },
]

export type ContractSearchScope = 'label' | 'contract-id' | 'notes'

const SEARCH_SCOPE_LABELS: Record<ContractSearchScope, string> = {
  label: 'Label',
  'contract-id': 'Contract ID',
  notes: 'Notes',
}

export type DensityMode = 'comfortable' | 'compact'

interface ContractListToolbarProps {
  search: string
  onSearchChange: (search: string) => void
  networkFilters: Network[]
  onNetworkFilterToggle: (network: Network) => void
  networkCounts: Record<NetworkFilter, number>
  sortBy: SortOption
  onSortChange: (sortBy: SortOption) => void
  viewMode: ViewMode
  onViewModeChange: (viewMode: ViewMode) => void
  displayMode: DisplayMode
  onDisplayModeChange: (displayMode: DisplayMode) => void
  density?: DensityMode
  onDensityChange?: (density: DensityMode) => void
  hasAnyContracts: boolean
  resultCount: number
  allVisibleSelected: boolean
  onToggleSelectAll: () => void
  /** Which fields the current search matched against, used to render scope badges. */
  activeSearchScopes?: ContractSearchScope[]
  /** Whether the current search matched any contract notes. */
  hasNoteMatches?: boolean
}

export default function ContractListToolbar({
  search,
  onSearchChange,
  networkFilters,
  onNetworkFilterToggle,
  networkCounts,
  sortBy,
  onSortChange,
  viewMode,
  onViewModeChange,
  displayMode,
  onDisplayModeChange,
  density = 'comfortable',
  onDensityChange,
  hasAnyContracts,
  resultCount,
  allVisibleSelected,
  onToggleSelectAll,
  activeSearchScopes = [],
  hasNoteMatches = false,
}: ContractListToolbarProps) {
  const scopesToShow = activeSearchScopes.filter(
    (scope) => scope !== 'notes' || hasNoteMatches
  )

  return (
    <>
      {/* Select all visible contracts (#658) */}
      <label className="inline-flex items-center gap-2 text-sm text-zinc-300 w-fit">
        <input
          type="checkbox"
          checked={allVisibleSelected}
          onChange={onToggleSelectAll}
          disabled={resultCount === 0}
          className="h-4 w-4 accent-indigo-500"
        />
        Select all
      </label>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Contracts</h1>
          <p className="text-sm text-zinc-500 mt-1">{resultCount} registered</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-[260px] relative">
            <label htmlFor="contract-search" className="sr-only">
              Search contracts
            </label>
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-zinc-500">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 103.5 10.5a7.5 7.5 0 0013.15 6.15z" />
              </svg>
            </span>
            <input
              id="contract-search"
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search by label, contract ID, or notes"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 py-2 pl-10 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {isSearchPending && (
              <span
                data-testid="search-pending-indicator"
                role="status"
                aria-label="Searching"
                className="pointer-events-none absolute inset-y-0 right-3 flex items-center"
              >
                <svg className="w-4 h-4 animate-spin text-zinc-500" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
              </span>
            )}
          </div>

          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="inline-flex items-center justify-center rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-700"
            >
              Clear search
            </button>
          )}
        </div>
      </div>

      {search && scopesToShow.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1.5"
          data-testid="contract-search-scope-badges"
          aria-label="Search match sources"
        >
          <span className="text-xs text-zinc-500">Matched in:</span>
          {scopesToShow.map((scope) => (
            <span
              key={scope}
              data-testid={`search-scope-badge-${scope}`}
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                scope === 'notes'
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                  : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
              }`}
            >
              {SEARCH_SCOPE_LABELS[scope]}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-900 border border-zinc-800 rounded-lg w-fit" role="group" aria-label="Filter by network">
          <button
            onClick={() => networkFilters.forEach((n) => onNetworkFilterToggle(n))}
            aria-pressed={networkFilters.length === 0}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
              networkFilters.length === 0
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
            }`}
          >
            All Networks
            <span className={`text-xs px-1.5 py-0.5 rounded-full ${networkFilters.length === 0 ? 'bg-indigo-500 text-indigo-100' : 'bg-zinc-800 text-zinc-500'}`}>
              {networkCounts.all}
            </span>
          </button>
          {NETWORK_FILTERS.map(({ value, label }) => {
            const isActive = networkFilters.includes(value)
            return (
              <label
                key={value}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-indigo-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
                }`}
              >
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={() => onNetworkFilterToggle(value)}
                  className="sr-only"
                  aria-label={`Filter by ${label}`}
                />
                {label}
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${isActive ? 'bg-indigo-500 text-indigo-100' : 'bg-zinc-800 text-zinc-500'}`}>
                  {networkCounts[value]}
                </span>
              </label>
            )
          })}
        </div>

        <div className="flex items-center gap-3">
          {hasAnyContracts && (
            <div className="relative">
              <select
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as SortOption)}
                className="appearance-none px-3 py-2 pr-8 rounded-lg bg-zinc-800 border border-zinc-700 text-sm font-medium text-zinc-200 hover:bg-zinc-750 focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors cursor-pointer"
                aria-label="Sort contracts"
              >
                {SORT_OPTIONS.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <svg className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          )}

          {hasAnyContracts && (
            <div className="flex items-center rounded-lg bg-zinc-800 border border-zinc-700 p-0.5">
              <button
                type="button"
                onClick={() => onViewModeChange('flat')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'flat' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Flat
              </button>
              <button
                type="button"
                onClick={() => onViewModeChange('grouped')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  viewMode === 'grouped' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                By Network
              </button>
            </div>
          )}

          {hasAnyContracts && (
            <Link
              href="/contracts/compare"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm font-medium text-zinc-300 hover:text-zinc-100 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
              <span className="hidden sm:inline">Compare</span>
            </Link>
          )}

          {hasAnyContracts && onDensityChange && (
            <div
              className="flex items-center rounded-lg bg-zinc-800 border border-zinc-700 p-0.5"
              role="group"
              aria-label="Table density"
            >
              <button
                type="button"
                aria-pressed={density === 'comfortable'}
                onClick={() => onDensityChange('comfortable')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  density === 'comfortable' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Comfortable
              </button>
              <button
                type="button"
                aria-pressed={density === 'compact'}
                onClick={() => onDensityChange('compact')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  density === 'compact' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Compact
              </button>
            </div>
          )}

          {hasAnyContracts && onInfiniteScrollChange && viewMode === 'flat' && (
            <button
              type="button"
              onClick={() => onInfiniteScrollChange(!infiniteScroll)}
              title={infiniteScroll ? 'Switch to paginated view' : 'Switch to infinite scroll'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                infiniteScroll
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:border-zinc-600'
              }`}
              aria-pressed={infiniteScroll}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M19 14l-7 7m0 0l-7-7m7 7V3" />
              </svg>
              Infinite scroll
            </button>
          )}

          <Link
            href="/contracts/new"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
            data-tour-add-contract
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span className="hidden sm:inline">Add Contract</span>
            <span className="sm:hidden">Add</span>
            <kbd className="hidden lg:inline rounded border border-indigo-400/40 bg-indigo-500/30 px-1.5 py-0.5 font-mono text-[11px] font-normal text-indigo-100">
              {NEW_CONTRACT_SHORTCUT_LABEL}
            </kbd>
          </Link>
        </div>
      </div>
    </>
  )
}