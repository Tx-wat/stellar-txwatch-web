import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { WatchedContract, Network } from '@/types'
import { STORAGE_KEYS } from '@/lib/storageKeys'

export type ViewMode = 'flat' | 'grouped'
export type NetworkFilter = 'all' | Network
export type SortOption =
  | 'newest'
  | 'oldest'
  | 'label-asc'
  | 'label-desc'
  | 'rule-count-desc'
  | 'last-alert'
  | 'severity-mix'

export const PAGE_SIZE = 12

const SORT_STORAGE_KEY = STORAGE_KEYS.CONTRACT_LIST_SORT
const SORT_OPTIONS: SortOption[] = ['newest', 'oldest', 'label-asc', 'label-desc', 'rule-count-desc', 'last-alert']

// Storage can be unavailable (private mode, blocked site data), so every access is guarded (#666).
function readStoredSort(): SortOption | null {
  try {
    // eslint-disable-next-line no-restricted-properties -- TODO(ADR-0001): route UI preference through storage helper
    const value = window.localStorage.getItem(SORT_STORAGE_KEY)
    return SORT_OPTIONS.find((option) => option === value) ?? null
  } catch {
    return null
  }
}

function writeStoredSort(sortBy: SortOption): void {
  try {
    // eslint-disable-next-line no-restricted-properties -- TODO(ADR-0001): route UI preference through storage helper
    window.localStorage.setItem(SORT_STORAGE_KEY, sortBy)
  } catch {
    // The sort still applies for this session.
  }
}

export interface ContractListState {
  search: string
  /** Empty array means "all networks" */
  networkFilters: Network[]
  sortBy: SortOption
  viewMode: ViewMode
  page: number
  selectedIds: string[]
  lastAnchorId: string | null
}

export type ContractListAction =
  | { type: 'setSearch'; search: string }
  | { type: 'toggleNetworkFilter'; network: Network }
  | { type: 'setNetworkFilters'; networks: Network[] }
  | { type: 'setSortBy'; sortBy: SortOption }
  | { type: 'setViewMode'; viewMode: ViewMode }
  | { type: 'setPage'; page: number }
  | { type: 'clearFilters' }
  | { type: 'toggleSelected'; id: string }
  | { type: 'selectRange'; orderedIds: string[]; targetId: string }
  | { type: 'setSelected'; ids: string[] }
  | { type: 'clearSelection' }

export function createInitialState(search = ''): ContractListState {
  return {
    search,
    networkFilters: [],
    sortBy: 'newest',
    viewMode: 'flat',
    page: 1,
    selectedIds: [],
    lastAnchorId: null,
  }
}

export function contractListReducer(
  state: ContractListState,
  action: ContractListAction
): ContractListState {
  switch (action.type) {
    // Keep selection across filter/sort/page changes; hidden selections are preserved but only visible items are actionable.
    case 'setSearch':
      return { ...state, search: action.search, page: 1 }
    case 'toggleNetworkFilter':
      return { ...state, networkFilters: state.networkFilters.includes(action.network)
        ? state.networkFilters.filter((n) => n !== action.network)
        : [...state.networkFilters, action.network], page: 1 }
    case 'setNetworkFilters':
      return { ...state, networkFilters: Array.from(new Set(action.networks)), page: 1 }
    case 'setSortBy':
      return { ...state, sortBy: action.sortBy }
    case 'setViewMode':
      return { ...state, viewMode: action.viewMode }
    case 'setPage':
      return { ...state, page: Math.max(1, action.page) }
    case 'clearFilters':
      return { ...state, search: '', networkFilters: [], page: 1 }
    case 'toggleSelected': {
      const exists = state.selectedIds.includes(action.id)
      return {
        ...state,
        selectedIds: exists
          ? state.selectedIds.filter((id) => id !== action.id)
          : [...state.selectedIds, action.id],
        lastAnchorId: action.id,
      }
    }
    case 'selectRange': {
      const { orderedIds, targetId } = action
      const anchor = state.lastAnchorId && orderedIds.includes(state.lastAnchorId)
        ? state.lastAnchorId
        : targetId
      const start = orderedIds.indexOf(anchor)
      const end = orderedIds.indexOf(targetId)
      if (start === -1 || end === -1) {
        return {
          ...state,
          selectedIds: Array.from(new Set([...state.selectedIds, targetId])),
          lastAnchorId: targetId,
        }
      }
      const [from, to] = start <= end ? [start, end] : [end, start]
      const rangeIds = orderedIds.slice(from, to + 1)
      return {
        ...state,
        selectedIds: Array.from(new Set([...state.selectedIds, ...rangeIds])),
        lastAnchorId: targetId,
      }
    }
    case 'setSelected':
      return { ...state, selectedIds: Array.from(new Set(action.ids)) }
    case 'clearSelection':
      return { ...state, selectedIds: [], lastAnchorId: null }
    default:
      return state
  }
}

export type ContractSearchScope = 'label' | 'contract_id' | 'notes'

export interface ContractSearchMatch {
  contract: WatchedContract
  /** Which fields matched the current query; empty when no query is active. */
  scopes: ContractSearchScope[]
}

/** Collapse runs of whitespace so notes match regardless of formatting (#791). */
export function normalizeSearchText(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
}

export function getContractSearchScopes(
  contract: WatchedContract,
  query: string
): ContractSearchScope[] {
  const normalizedQuery = normalizeSearchText(query)
  if (!normalizedQuery) return []

  const scopes: ContractSearchScope[] = []
  if (normalizeSearchText(contract.label).includes(normalizedQuery)) scopes.push('label')
  if (normalizeSearchText(contract.contract_id).includes(normalizedQuery)) scopes.push('contract_id')
  // Whitespace-only notes normalize to '' and therefore never match (#791)
  if (normalizeSearchText(contract.notes).includes(normalizedQuery)) scopes.push('notes')
  return scopes
}

export function filterContractsWithScopes(
  contracts: WatchedContract[],
  networkFilters: Network[],
  search: string
): ContractSearchMatch[] {
  const byNetwork =
    networkFilters.length === 0
      ? contracts
      : contracts.filter((contract) => networkFilters.includes(contract.network))

  const query = normalizeSearchText(search)
  if (!query) return byNetwork.map((contract) => ({ contract, scopes: [] }))

  const matches: ContractSearchMatch[] = []
  for (const contract of byNetwork) {
    const scopes = getContractSearchScopes(contract, query)
    if (scopes.length > 0) matches.push({ contract, scopes })
  }
  return matches
}

export function filterContracts(
  contracts: WatchedContract[],
  networkFilters: Network[],
  search: string
): WatchedContract[] {
  return filterContractsWithScopes(contracts, networkFilters, search).map((match) => match.contract)
}

/**
 * `lastAlertTimes` is keyed by contract_id (the shape returned by getLastAlertTimes()).
 * It is only read for the 'last-alert' sort.
 */
export function sortContractList(
  contracts: WatchedContract[],
  sortBy: SortOption,
  lastAlertTimes: Record<string, number> = {},
  severityMix: Record<string, SeverityMix> = {}
): WatchedContract[] {
  const sorted = [...contracts]
  switch (sortBy) {
    case 'oldest':
      return sorted.sort((a, b) => a.created_at - b.created_at)
    case 'label-asc':
      return sorted.sort((a, b) => a.label.localeCompare(b.label))
    case 'label-desc':
      return sorted.sort((a, b) => b.label.localeCompare(a.label))
    case 'rule-count-desc':
      return sorted.sort((a, b) => {
        const diff = (b.rules?.length ?? 0) - (a.rules?.length ?? 0)
        return diff !== 0 ? diff : b.created_at - a.created_at
      })
    // Most recent alert first; contracts that never alerted go last, newest-created first (#598)
    case 'last-alert':
      return sorted.sort((a, b) => {
        const diff = (lastAlertTimes[b.contract_id] ?? 0) - (lastAlertTimes[a.contract_id] ?? 0)
        return diff !== 0 ? diff : b.created_at - a.created_at
      })
    // Most critical alerts first (count, then share of critical), then label and id for stable ties.
    case 'severity-mix':
      return sorted.sort((a, b) => {
        const am = severityMix[a.contract_id] ?? { critical: 0, total: 0 }
        const bm = severityMix[b.contract_id] ?? { critical: 0, total: 0 }
        if (bm.critical !== am.critical) return bm.critical - am.critical
        const aShare = am.total > 0 ? am.critical / am.total : 0
        const bShare = bm.total > 0 ? bm.critical / bm.total : 0
        if (bShare !== aShare) return bShare - aShare
        const labelDiff = a.label.toLowerCase().localeCompare(b.label.toLowerCase())
        if (labelDiff !== 0) return labelDiff
        return a.id.localeCompare(b.id)
      })
    case 'newest':
    default:
      return sorted.sort((a, b) => b.created_at - a.created_at)
  }
}

export function getTotalPages(count: number, pageSize = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(count / pageSize))
}

export function paginate<T>(items: T[], page: number, pageSize = PAGE_SIZE): T[] {
  return items.slice((page - 1) * pageSize, page * pageSize)
}

export function groupByNetwork(contracts: WatchedContract[]): Record<Network, WatchedContract[]> {
  const groups: Record<Network, WatchedContract[]> = {
    mainnet: [],
    testnet: [],
    futurenet: [],
  }
  for (const contract of contracts) {
    groups[contract.network].push(contract)
  }
  return groups
}

export function countByNetwork(contracts: WatchedContract[]): Record<NetworkFilter, number> {
  const counts: Record<NetworkFilter, number> = {
    all: contracts.length,
    mainnet: 0,
    testnet: 0,
    futurenet: 0,
  }
  for (const contract of contracts) {
    counts[contract.network] += 1
  }
  return counts
}

export const SEARCH_DEBOUNCE_MS = 200

export function useContractListState(
  contracts: WatchedContract[],
  initialSearch = '',
  lastAlertTimes: Record<string, number> = {},
  severityMix: Record<string, SeverityMix> = {}
) {
  const [state, dispatch] = useReducer(contractListReducer, initialSearch, createInitialState)
  const [debouncedSearch, setDebouncedSearch] = useState(state.search)
  const [isSearchPending, setIsSearchPending] = useState(false)

  useEffect(() => {
    setIsSearchPending(true)
    const timer = setTimeout(() => {
      setDebouncedSearch(state.search)
      setIsSearchPending(false)
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [state.search])

  const matches = useMemo(
    () => filterContractsWithScopes(contracts, state.networkFilters, debouncedSearch),
    [contracts, state.networkFilters, debouncedSearch]
  )
  const filtered = useMemo(() => matches.map((match) => match.contract), [matches])
  const searchScopes = useMemo(() => {
    const scopes: Record<string, ContractSearchScope[]> = {}
    for (const match of matches) {
      if (match.scopes.length > 0) scopes[match.contract.id] = match.scopes
    }
    return scopes
  }, [matches])
  const sorted = useMemo(
    () => sortContractList(filtered, state.sortBy, lastAlertTimes, severityMix),
    [filtered, state.sortBy, lastAlertTimes, severityMix]
  )
  const totalPages = getTotalPages(sorted.length)
  const paginated = useMemo(() => paginate(sorted, state.page), [sorted, state.page])
  const grouped = useMemo(() => groupByNetwork(sorted), [sorted])
  const networkCounts = useMemo(() => countByNetwork(contracts), [contracts])

  useEffect(() => {
    if (state.page > totalPages) {
      dispatch({ type: 'setPage', page: totalPages })
    }
  }, [state.page, totalPages])

  useEffect(() => {
    options?.onPageChange?.(state.page)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.page])

  // Drop selections for contracts that no longer exist
  useEffect(() => {
    const existing = new Set(contracts.map((contract) => contract.id))
    if (state.selectedIds.some((id) => !existing.has(id))) {
      dispatch({ type: 'setSelected', ids: state.selectedIds.filter((id) => existing.has(id)) })
    }
  }, [contracts, state.selectedIds])

  // Restore after mount so the server render and the first client render match (#666).
  useEffect(() => {
    const stored = readStoredSort()
    if (stored) dispatch({ type: 'setSortBy', sortBy: stored })
  }, [])

  const visible = state.viewMode === 'grouped' ? sorted : paginated
  const allVisibleSelected =
    visible.length > 0 && visible.every((contract) => state.selectedIds.includes(contract.id))

  const setSearch = useCallback((search: string) => dispatch({ type: 'setSearch', search }), [])
  const toggleNetworkFilter = useCallback(
    (network: Network) => dispatch({ type: 'toggleNetworkFilter', network }),
    []
  )
  const setNetworkFilters = useCallback(
    (networks: Network[]) => dispatch({ type: 'setNetworkFilters', networks }),
    []
  )
  const setSortBy = useCallback((sortBy: SortOption) => {
    dispatch({ type: 'setSortBy', sortBy })
    writeStoredSort(sortBy)
  }, [])
  const setViewMode = useCallback((viewMode: ViewMode) => dispatch({ type: 'setViewMode', viewMode }), [])
  const setPage = useCallback((page: number) => dispatch({ type: 'setPage', page }), [])
  const clearFilters = useCallback(() => dispatch({ type: 'clearFilters' }), [])
  const toggleSelected = useCallback((id: string) => dispatch({ type: 'toggleSelected', id }), [])
  const selectRange = useCallback((orderedIds: string[], targetId: string) => dispatch({ type: 'selectRange', orderedIds, targetId }), [])
  const clearSelection = useCallback(() => dispatch({ type: 'clearSelection' }), [])
  const toggleSelectAllVisible = useCallback(() => {
    const visibleIds = visible.map((contract) => contract.id)
    if (allVisibleSelected) {
      dispatch({ type: 'setSelected', ids: state.selectedIds.filter((id) => !visibleIds.includes(id)) })
    } else {
      dispatch({ type: 'setSelected', ids: [...state.selectedIds, ...visibleIds] })
    }
  }, [visible, allVisibleSelected, state.selectedIds])

  return {
    ...state,
    filtered,
    searchScopes,
    sorted,
    paginated,
    grouped,
    networkCounts,
    totalPages,
    isSearchPending,
    allVisibleSelected,
    setSearch,
    toggleNetworkFilter,
    setNetworkFilters,
    setSortBy,
    setViewMode,
    setPage,
    clearFilters,
    toggleSelected,
    selectRange,
    toggleSelectAllVisible,
    clearSelection,
  }
}
