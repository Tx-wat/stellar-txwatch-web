// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useOnboardingTour } from '@/hooks/useOnboardingTour'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { trackWindowListeners } from './fixtures/windowListeners'

const KEY = STORAGE_KEYS.ONBOARDING_COMPLETED

beforeEach(() => {
  window.localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useOnboardingTour — first visit', () => {
  it('shows the tour from the first step when it was never completed', () => {
    const { result } = renderHook(() => useOnboardingTour())
    expect(result.current.mounted).toBe(true)
    expect(result.current.showTour).toBe(true)
    expect(result.current.isCompleted).toBe(false)
    expect(result.current.currentStep).toBe(0)
  })

  it('exposes the three steps in order, each with a selector for its target', () => {
    const { result } = renderHook(() => useOnboardingTour())
    expect(result.current.steps.map((step) => step.id)).toEqual(['add-contract', 'configure-rules', 'test-webhook'])
    for (const step of result.current.steps) {
      expect(step.title).not.toBe('')
      expect(step.description).not.toBe('')
      expect(step.selector).toMatch(/^\[data-tour-[a-z-]+\]$/)
    }
  })

  it('does not write to storage just by being shown', () => {
    renderHook(() => useOnboardingTour())
    expect(window.localStorage.getItem(KEY)).toBeNull()
  })
})

describe('useOnboardingTour — returning visit', () => {
  it('stays hidden once the tour was completed', () => {
    window.localStorage.setItem(KEY, 'true')
    const { result } = renderHook(() => useOnboardingTour())
    expect(result.current.mounted).toBe(true)
    expect(result.current.showTour).toBe(false)
    expect(result.current.isCompleted).toBe(true)
  })

  it('treats any stored value as completed', () => {
    window.localStorage.setItem(KEY, '1')
    const { result } = renderHook(() => useOnboardingTour())
    expect(result.current.showTour).toBe(false)
  })
})

describe('useOnboardingTour — stepping', () => {
  it('moves forward and back through the steps', () => {
    const { result } = renderHook(() => useOnboardingTour())
    act(() => result.current.nextStep())
    expect(result.current.currentStep).toBe(1)
    act(() => result.current.nextStep())
    expect(result.current.currentStep).toBe(2)
    act(() => result.current.previousStep())
    expect(result.current.currentStep).toBe(1)
    act(() => result.current.previousStep())
    expect(result.current.currentStep).toBe(0)
  })

  it('cannot go back from the first step', () => {
    const { result } = renderHook(() => useOnboardingTour())
    act(() => result.current.previousStep())
    expect(result.current.currentStep).toBe(0)
    expect(result.current.showTour).toBe(true)
  })

  it('persists nothing while the user is still stepping', () => {
    const { result } = renderHook(() => useOnboardingTour())
    act(() => result.current.nextStep())
    act(() => result.current.nextStep())
    expect(window.localStorage.getItem(KEY)).toBeNull()
    expect(result.current.showTour).toBe(true)
  })
})

describe('useOnboardingTour — completing', () => {
  it('finishing the last step completes the tour and persists it', () => {
    const { result } = renderHook(() => useOnboardingTour())
    act(() => result.current.nextStep())
    act(() => result.current.nextStep())
    act(() => result.current.nextStep())
    expect(result.current.showTour).toBe(false)
    expect(result.current.isCompleted).toBe(true)
    expect(window.localStorage.getItem(KEY)).toBe('true')
  })

  it('skipping from the first step completes the tour and persists it', () => {
    const { result } = renderHook(() => useOnboardingTour())
    act(() => result.current.skipTour())
    expect(result.current.showTour).toBe(false)
    expect(result.current.isCompleted).toBe(true)
    expect(window.localStorage.getItem(KEY)).toBe('true')
  })

  it('skipping part-way through counts as completing it', () => {
    const { result } = renderHook(() => useOnboardingTour())
    act(() => result.current.nextStep())
    act(() => result.current.skipTour())
    expect(result.current.showTour).toBe(false)
    expect(window.localStorage.getItem(KEY)).toBe('true')
  })

  it('completeTour is the same as skipping', () => {
    const { result } = renderHook(() => useOnboardingTour())
    act(() => result.current.completeTour())
    expect(result.current.showTour).toBe(false)
    expect(result.current.isCompleted).toBe(true)
    expect(window.localStorage.getItem(KEY)).toBe('true')
  })

  it('completing twice is harmless', () => {
    const { result } = renderHook(() => useOnboardingTour())
    act(() => result.current.completeTour())
    act(() => result.current.completeTour())
    expect(result.current.isCompleted).toBe(true)
    expect(window.localStorage.getItem(KEY)).toBe('true')
  })

  it('a completed tour stays completed on the next mount', () => {
    const first = renderHook(() => useOnboardingTour())
    act(() => first.result.current.skipTour())
    first.unmount()

    const second = renderHook(() => useOnboardingTour())
    expect(second.result.current.showTour).toBe(false)
    expect(second.result.current.isCompleted).toBe(true)
  })

  it('an unfinished tour starts again from the first step on the next mount', () => {
    const first = renderHook(() => useOnboardingTour())
    act(() => first.result.current.nextStep())
    act(() => first.result.current.nextStep())
    first.unmount()

    const second = renderHook(() => useOnboardingTour())
    expect(second.result.current.showTour).toBe(true)
    expect(second.result.current.currentStep).toBe(0)
  })

  it('uses the shared storage key rather than a literal', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const { result } = renderHook(() => useOnboardingTour())
    act(() => result.current.skipTour())
    expect(setItem).toHaveBeenCalledWith(STORAGE_KEYS.ONBOARDING_COMPLETED, 'true')
  })
})

describe('useOnboardingTour — lifecycle', () => {
  it('leaves no window listeners behind after unmount', () => {
    const listeners = trackWindowListeners()
    const { result, unmount } = renderHook(() => useOnboardingTour())
    act(() => result.current.nextStep())
    unmount()
    expect(listeners.outstanding()).toEqual([])
    listeners.restore()
  })
})
