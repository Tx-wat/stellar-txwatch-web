// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useExplorerPreference } from '@/hooks/useExplorerPreference'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { trackWindowListeners } from './fixtures/windowListeners'

const KEY = `${STORAGE_KEYS.SETTINGS}:explorer`

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useExplorerPreference — fallback', () => {
  it('defaults to Stellar Expert when nothing is stored', () => {
    const { result } = renderHook(() => useExplorerPreference())
    expect(result.current).toBe('stellar-expert')
  })

  it('ignores a stored value that is not a known explorer', () => {
    window.localStorage.setItem(KEY, 'etherscan')
    const { result } = renderHook(() => useExplorerPreference())
    expect(result.current).toBe('stellar-expert')
  })

  it('ignores an empty stored value', () => {
    window.localStorage.setItem(KEY, '')
    const { result } = renderHook(() => useExplorerPreference())
    expect(result.current).toBe('stellar-expert')
  })

  it('is case-sensitive about stored values', () => {
    window.localStorage.setItem(KEY, 'Horizon')
    const { result } = renderHook(() => useExplorerPreference())
    expect(result.current).toBe('stellar-expert')
  })

  it('falls back to the default when storage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError')
    })
    const { result } = renderHook(() => useExplorerPreference())
    expect(result.current).toBe('stellar-expert')
  })
})

describe('useExplorerPreference — stored preference', () => {
  it.each(['stellar-expert', 'stellarchain', 'horizon'] as const)('returns the stored %s preference', (explorer) => {
    window.localStorage.setItem(KEY, explorer)
    const { result } = renderHook(() => useExplorerPreference())
    expect(result.current).toBe(explorer)
  })

  it('reads the explorer key under the settings prefix and nothing else', () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem')
    renderHook(() => useExplorerPreference())
    expect(getItem).toHaveBeenCalledWith(KEY)
    expect(getItem).toHaveBeenCalledTimes(1)
  })

  it('does not write to storage while reading', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    renderHook(() => useExplorerPreference())
    expect(setItem).not.toHaveBeenCalled()
  })

  it('picks up a changed preference the next time it mounts', () => {
    window.localStorage.setItem(KEY, 'horizon')
    const first = renderHook(() => useExplorerPreference())
    expect(first.result.current).toBe('horizon')
    first.unmount()

    window.localStorage.setItem(KEY, 'stellarchain')
    const second = renderHook(() => useExplorerPreference())
    expect(second.result.current).toBe('stellarchain')
  })

  it('falls back to the default once the stored value is removed', () => {
    window.localStorage.setItem(KEY, 'horizon')
    window.localStorage.removeItem(KEY)
    const { result } = renderHook(() => useExplorerPreference())
    expect(result.current).toBe('stellar-expert')
  })

  it('keeps the same value across re-renders', () => {
    window.localStorage.setItem(KEY, 'stellarchain')
    const { result, rerender } = renderHook(() => useExplorerPreference())
    rerender()
    rerender()
    expect(result.current).toBe('stellarchain')
  })
})

describe('useExplorerPreference — lifecycle', () => {
  it('registers no window listeners that outlive the component', () => {
    const listeners = trackWindowListeners()
    const { unmount } = renderHook(() => useExplorerPreference())
    unmount()
    expect(listeners.outstanding()).toEqual([])
    listeners.restore()
  })
})
