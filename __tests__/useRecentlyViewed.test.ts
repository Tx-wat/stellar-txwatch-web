// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useRecentlyViewed } from '@/hooks/useRecentlyViewed'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { trackWindowListeners } from './fixtures/windowListeners'

const KEY = STORAGE_KEYS.RECENTLY_VIEWED
const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? 'null')

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useRecentlyViewed — reading', () => {
  it('starts empty when nothing is stored', () => {
    const { result } = renderHook(() => useRecentlyViewed())
    expect(result.current.recentIds).toEqual([])
  })

  it('loads the stored ids, newest first, on mount', () => {
    window.localStorage.setItem(KEY, JSON.stringify(['c', 'b', 'a']))
    const { result } = renderHook(() => useRecentlyViewed())
    expect(result.current.recentIds).toEqual(['c', 'b', 'a'])
  })

  it('treats corrupt JSON as an empty list', () => {
    window.localStorage.setItem(KEY, '{not json')
    const { result } = renderHook(() => useRecentlyViewed())
    expect(result.current.recentIds).toEqual([])
  })

  it('treats a stored value that is not an array as an empty list', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ ids: ['a'] }))
    const { result } = renderHook(() => useRecentlyViewed())
    expect(result.current.recentIds).toEqual([])
  })

  it('drops stored entries that are not strings', () => {
    window.localStorage.setItem(KEY, JSON.stringify(['a', 1, null, { id: 'x' }, 'b']))
    const { result } = renderHook(() => useRecentlyViewed())
    expect(result.current.recentIds).toEqual(['a', 'b'])
  })

  it('falls back to an empty list when reading storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const { result } = renderHook(() => useRecentlyViewed())
    expect(result.current.recentIds).toEqual([])
  })
})

describe('useRecentlyViewed — recordView', () => {
  it('puts the newest view first and persists it', () => {
    const { result } = renderHook(() => useRecentlyViewed())
    act(() => result.current.recordView('a'))
    act(() => result.current.recordView('b'))
    expect(result.current.recentIds).toEqual(['b', 'a'])
    expect(stored()).toEqual(['b', 'a'])
  })

  it('moves a re-viewed id to the front instead of duplicating it', () => {
    const { result } = renderHook(() => useRecentlyViewed())
    act(() => result.current.recordView('a'))
    act(() => result.current.recordView('b'))
    act(() => result.current.recordView('c'))
    act(() => result.current.recordView('a'))
    expect(result.current.recentIds).toEqual(['a', 'c', 'b'])
    expect(stored()).toEqual(['a', 'c', 'b'])
  })

  it('keeps only the five most recent ids, dropping the oldest', () => {
    const { result } = renderHook(() => useRecentlyViewed())
    for (const id of ['1', '2', '3', '4', '5', '6', '7']) {
      act(() => result.current.recordView(id))
    }
    expect(result.current.recentIds).toEqual(['7', '6', '5', '4', '3'])
    expect(stored()).toEqual(['7', '6', '5', '4', '3'])
  })

  it('re-viewing the oldest of five keeps all five', () => {
    const { result } = renderHook(() => useRecentlyViewed())
    for (const id of ['1', '2', '3', '4', '5']) {
      act(() => result.current.recordView(id))
    }
    act(() => result.current.recordView('1'))
    expect(result.current.recentIds).toEqual(['1', '5', '4', '3', '2'])
  })

  it('prunes a stored list that is already over the limit on the next view', () => {
    window.localStorage.setItem(KEY, JSON.stringify(['a', 'b', 'c', 'd', 'e', 'f', 'g']))
    const { result } = renderHook(() => useRecentlyViewed())
    act(() => result.current.recordView('z'))
    expect(result.current.recentIds).toEqual(['z', 'a', 'b', 'c', 'd'])
  })

  it('keeps the in-memory list when storage is full', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError')
    })
    const { result } = renderHook(() => useRecentlyViewed())
    expect(() => act(() => result.current.recordView('a'))).not.toThrow()
    expect(result.current.recentIds).toEqual(['a'])
  })
})

describe('useRecentlyViewed — removeFromRecent', () => {
  it('removes an id and persists the result', () => {
    window.localStorage.setItem(KEY, JSON.stringify(['c', 'b', 'a']))
    const { result } = renderHook(() => useRecentlyViewed())
    act(() => result.current.removeFromRecent('b'))
    expect(result.current.recentIds).toEqual(['c', 'a'])
    expect(stored()).toEqual(['c', 'a'])
  })

  it('leaves the list alone for an id that is not in it', () => {
    window.localStorage.setItem(KEY, JSON.stringify(['b', 'a']))
    const { result } = renderHook(() => useRecentlyViewed())
    act(() => result.current.removeFromRecent('zzz'))
    expect(result.current.recentIds).toEqual(['b', 'a'])
    expect(stored()).toEqual(['b', 'a'])
  })

  it('can empty the list', () => {
    window.localStorage.setItem(KEY, JSON.stringify(['a']))
    const { result } = renderHook(() => useRecentlyViewed())
    act(() => result.current.removeFromRecent('a'))
    expect(result.current.recentIds).toEqual([])
    expect(stored()).toEqual([])
  })
})

describe('useRecentlyViewed — persistence and lifecycle', () => {
  it('a later mount sees what an earlier one recorded', () => {
    const first = renderHook(() => useRecentlyViewed())
    act(() => first.result.current.recordView('a'))
    act(() => first.result.current.recordView('b'))
    first.unmount()

    const second = renderHook(() => useRecentlyViewed())
    expect(second.result.current.recentIds).toEqual(['b', 'a'])
  })

  it('keeps stable callbacks across renders', () => {
    const { result, rerender } = renderHook(() => useRecentlyViewed())
    const { recordView, removeFromRecent } = result.current
    act(() => result.current.recordView('a'))
    rerender()
    expect(result.current.recordView).toBe(recordView)
    expect(result.current.removeFromRecent).toBe(removeFromRecent)
  })

  it('leaves no window listeners behind after unmount', () => {
    const listeners = trackWindowListeners()
    const { result, unmount } = renderHook(() => useRecentlyViewed())
    act(() => result.current.recordView('a'))
    unmount()
    expect(listeners.outstanding()).toEqual([])
    listeners.restore()
  })
})
