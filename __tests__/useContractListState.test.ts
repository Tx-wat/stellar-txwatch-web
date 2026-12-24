import { WatchedContract } from '@/types'
import {
  PAGE_SIZE,
  contractListReducer,
  countByNetwork,
  createInitialState,
  filterContracts,
  getTotalPages,
  groupByNetwork,
  paginate,
  sortContractList,
} from '@/hooks/useContractListState'

function makeContract(overrides: Partial<WatchedContract>): WatchedContract {
  return {
    id: 'id',
    contract_id: 'CABC',
    label: 'Contract',
    network: 'testnet',
    rules: [],
    created_at: 0,
    ...overrides,
  } as WatchedContract
}

const contracts = [
  makeContract({ id: '1', label: 'Escrow Manager', contract_id: 'CESCROW', network: 'mainnet', created_at: 100 }),
  makeContract({ id: '2', label: 'Payment Router', contract_id: 'CPAY', network: 'testnet', created_at: 300 }),
  makeContract({ id: '3', label: 'token service', contract_id: 'CTOKEN', network: 'futurenet', created_at: 200 }),
]

describe('useContractListState — reducer', () => {
  it('creates initial state with the given search', () => {
    expect(createInitialState('foo')).toMatchObject({ search: 'foo', networkFilters: [], sortBy: 'newest', page: 1 })
  })

  it('resets page when search or network filter changes', () => {
    const state = { ...createInitialState(), page: 3 }
    expect(contractListReducer(state, { type: 'setSearch', search: 'x' }).page).toBe(1)
    expect(contractListReducer(state, { type: 'toggleNetworkFilter', network: 'mainnet' }).page).toBe(1)
  })

  it('toggles multiple network filters on and off', () => {
    let state = contractListReducer(createInitialState(), { type: 'toggleNetworkFilter', network: 'mainnet' })
    expect(state.networkFilters).toEqual(['mainnet'])
    state = contractListReducer(state, { type: 'toggleNetworkFilter', network: 'testnet' })
    expect(state.networkFilters).toEqual(['mainnet', 'testnet'])
    state = contractListReducer(state, { type: 'toggleNetworkFilter', network: 'mainnet' })
    expect(state.networkFilters).toEqual(['testnet'])
  })

  it('keeps page when sort changes', () => {
    const state = { ...createInitialState(), page: 2 }
    expect(contractListReducer(state, { type: 'setSortBy', sortBy: 'oldest' }).page).toBe(2)
  })

  it('never sets page below 1', () => {
    expect(contractListReducer(createInitialState(), { type: 'setPage', page: 0 }).page).toBe(1)
  })

  it('clearFilters resets search and network filter', () => {
    const state = { ...createInitialState('abc'), networkFilters: ['mainnet' as const], page: 4 }
    expect(contractListReducer(state, { type: 'clearFilters' })).toMatchObject({ search: '', networkFilters: [], page: 1 })
  })

  it('toggles selection on and off', () => {
    let state = contractListReducer(createInitialState(), { type: 'toggleSelected', id: '1' })
    expect(state.selectedIds).toEqual(['1'])
    state = contractListReducer(state, { type: 'toggleSelected', id: '1' })
    expect(state.selectedIds).toEqual([])
  })

  it('dedupes ids on setSelected and clears selection', () => {
    let state = contractListReducer(createInitialState(), { type: 'setSelected', ids: ['1', '1', '2'] })
    expect(state.selectedIds).toEqual(['1', '2'])
    state = contractListReducer(state, { type: 'clearSelection' })
    expect(state.selectedIds).toEqual([])
  })
})

describe('useContractListState — derivations', () => {
  it('filters by network', () => {
    expect(filterContracts(contracts, ['mainnet'], '').map((c) => c.id)).toEqual(['1'])
    expect(filterContracts(contracts, [], '')).toHaveLength(3)
  })

  it('filters by multiple networks', () => {
    expect(filterContracts(contracts, ['mainnet', 'futurenet'], '').map((c) => c.id).sort()).toEqual(['1', '3'])
  })

  it('filters by label or contract id, case-insensitively', () => {
    expect(filterContracts(contracts, [], 'ESCROW').map((c) => c.id)).toEqual(['1'])
    expect(filterContracts(contracts, [], 'ctoken').map((c) => c.id)).toEqual(['3'])
    expect(filterContracts(contracts, [], '   ')).toHaveLength(3)
  })

  it('matches a contract_id substring (#581)', () => {
    expect(filterContracts(contracts, 'all', 'PAY').map((c) => c.id)).toEqual(['2'])
    expect(filterContracts(contracts, 'all', 'escrow').map((c) => c.id)).toEqual(['1'])
    expect(filterContracts(contracts, 'all', 'ZZZZ')).toHaveLength(0)
  })

  it('combines network and search filters', () => {
    expect(filterContracts(contracts, ['testnet'], 'escrow')).toHaveLength(0)
  })

  it('sorts by every option', () => {
    expect(sortContractList(contracts, 'newest').map((c) => c.id)).toEqual(['2', '3', '1'])
    expect(sortContractList(contracts, 'oldest').map((c) => c.id)).toEqual(['1', '3', '2'])
    expect(sortContractList(contracts, 'label-asc').map((c) => c.id)).toEqual(['1', '2', '3'])
    expect(sortContractList(contracts, 'label-desc').map((c) => c.id)).toEqual(['3', '2', '1'])
  })

  it('sorts by last alert time with never-alerted contracts last', () => {
    const list = [
      makeContract({ id: 'a', contract_id: 'CA', created_at: 1 }),
      makeContract({ id: 'b', contract_id: 'CB', created_at: 2 }),
      makeContract({ id: 'c', contract_id: 'CC', created_at: 3 }),
      makeContract({ id: 'd', contract_id: 'CD', created_at: 4 }),
    ]
    const times = { CA: 500, CC: 900 }
    expect(sortContractList(list, 'last-alert', times).map((c) => c.id)).toEqual(['c', 'a', 'd', 'b'])
    expect(sortContractList(list, 'last-alert').map((c) => c.id)).toEqual(['d', 'c', 'b', 'a'])
  })

  it('does not mutate the input when sorting', () => {
    const copy = [...contracts]
    sortContractList(contracts, 'oldest')
    expect(contracts).toEqual(copy)
  })

  it('paginates and computes total pages', () => {
    const items = Array.from({ length: PAGE_SIZE * 2 + 1 }, (_, i) => i)
    expect(getTotalPages(items.length)).toBe(3)
    expect(getTotalPages(0)).toBe(1)
    expect(paginate(items, 3)).toEqual([PAGE_SIZE * 2])
  })

  it('groups and counts by network', () => {
    const groups = groupByNetwork(contracts)
    expect(groups.mainnet.map((c) => c.id)).toEqual(['1'])
    expect(groups.testnet.map((c) => c.id)).toEqual(['2'])
    expect(countByNetwork(contracts)).toEqual({ all: 3, mainnet: 1, testnet: 1, futurenet: 1 })
  })
})

describe('useContractListState — page persistence options', () => {
  it('uses initialPage from options', () => {
    const state = (() => {
      const { search, initialPage } = { search: '', initialPage: 3 }
      return { ...createInitialState(search), page: initialPage }
    })()
    expect(state.page).toBe(3)
  })

  it('defaults to page 1 when no initialPage provided', () => {
    expect(createInitialState('').page).toBe(1)
  })
})
