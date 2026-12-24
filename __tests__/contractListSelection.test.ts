import { describe, it, expect } from 'vitest'
import { contractListReducer, createInitialState } from '@/hooks/useContractListState'

describe('contract list selection (#777)', () => {
  it('selects a range between anchor and target in asc order', () => {
    let state = createInitialState()
    state = contractListReducer(state, { type: 'toggleSelected', id: 'a' }) // anchor
    state = contractListReducer(state, { type: 'selectRange', orderedIds: ['a', 'b', 'c', 'd'], targetId: 'd' })
    expect(state.selectedIds).toEqual(['a', 'b', 'c', 'd'])
  })

  it('selects a range in desc-sorted order (orderedIds reflect sort)', () => {
    let state = createInitialState()
    state = contractListReducer(state, { type: 'toggleSelected', id: 'd' }) // anchor
    // desc order list
    state = contractListReducer(state, { type: 'selectRange', orderedIds: ['d', 'c', 'b', 'a'], targetId: 'b' })
    expect(state.selectedIds).toEqual(['d', 'c', 'b'])
  })

  it('shift-range extends without dropping existing selections', () => {
    let state = createInitialState()
    state = contractListReducer(state, { type: 'toggleSelected', id: 'x' })
    state = contractListReducer(state, { type: 'toggleSelected', id: 'a' })
    state = contractListReducer(state, { type: 'selectRange', orderedIds: ['a', 'b', 'c'], targetId: 'c' })
    expect(state.selectedIds).toEqual(['x', 'a', 'b', 'c'])
  })

  it('persists selection across filter/sort/page changes', () => {
    let state = createInitialState()
    state = contractListReducer(state, { type: 'toggleSelected', id: 'a' })
    state = contractListReducer(state, { type: 'toggleSelected', id: 'b' })
    state = contractListReducer(state, { type: 'setSearch', search: 'foo' })
    state = contractListReducer(state, { type: 'setSortBy', sortBy: 'oldest' })
    state = contractListReducer(state, { type: 'setPage', page: 2 })
    expect(state.selectedIds).toEqual(['a', 'b'])
  })

  it('clearSelection clears ids and anchor', () => {
    let state = createInitialState()
    state = contractListReducer(state, { type: 'toggleSelected', id: 'a' })
    state = contractListReducer(state, { type: 'clearSelection' })
    expect(state.selectedIds).toEqual([])
    expect(state.lastAnchorId).toBeNull()
  })
})
