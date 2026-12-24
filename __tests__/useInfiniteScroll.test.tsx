// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, renderHook, act } from '@testing-library/react'
import { useInfiniteScroll } from '@/hooks/useInfiniteScroll'

/**
 * jsdom has no IntersectionObserver. This double records every instance so a
 * test can fire an intersection by hand and check what was disconnected.
 */
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []
  readonly observed: Element[] = []
  disconnected = false

  constructor(
    private readonly callback: IntersectionObserverCallback,
    readonly options?: IntersectionObserverInit,
  ) {
    FakeIntersectionObserver.instances.push(this)
  }

  observe(element: Element) {
    this.observed.push(element)
  }
  unobserve() {}
  takeRecords() {
    return []
  }
  disconnect() {
    this.disconnected = true
  }
  /** Fire the callback as if the sentinel's visibility changed. */
  trigger(isIntersecting: boolean) {
    this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
}

const instances = () => FakeIntersectionObserver.instances
const live = () => instances().filter((observer) => !observer.disconnected)

type Options = Parameters<typeof useInfiniteScroll>[0]
let latest: ReturnType<typeof useInfiniteScroll>

/** Renders the hook with its sentinel attached to a real element, as a list would. */
function Harness(props: Options) {
  latest = useInfiniteScroll(props)
  return <div ref={latest.sentinelRef} data-testid="sentinel" />
}

beforeEach(() => {
  FakeIntersectionObserver.instances = []
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useInfiniteScroll — first page', () => {
  it('starts with one page visible and more to load', () => {
    render(<Harness total={50} pageSize={10} />)
    expect(latest.visibleCount).toBe(10)
    expect(latest.hasMore).toBe(true)
  })

  it('shows everything when the total is smaller than a page', () => {
    render(<Harness total={4} pageSize={10} />)
    expect(latest.visibleCount).toBe(4)
    expect(latest.hasMore).toBe(false)
  })

  it('shows nothing, and no more, for an empty list', () => {
    render(<Harness total={0} pageSize={10} />)
    expect(latest.visibleCount).toBe(0)
    expect(latest.hasMore).toBe(false)
  })
})

describe('useInfiniteScroll — scroll threshold', () => {
  it('observes the sentinel with a 200px root margin', () => {
    const { getByTestId } = render(<Harness total={50} pageSize={10} />)
    expect(instances()).toHaveLength(1)
    expect(instances()[0].observed).toEqual([getByTestId('sentinel')])
    expect(instances()[0].options).toEqual({ rootMargin: '200px' })
  })

  it('loads the next page when the sentinel scrolls into view', () => {
    render(<Harness total={50} pageSize={10} />)
    act(() => live()[0].trigger(true))
    expect(latest.visibleCount).toBe(20)
    expect(latest.hasMore).toBe(true)
  })

  it('ignores the sentinel leaving the viewport', () => {
    render(<Harness total={50} pageSize={10} />)
    act(() => live()[0].trigger(false))
    expect(latest.visibleCount).toBe(10)
  })

  it('keeps loading a page at a time and stops at the total', () => {
    render(<Harness total={25} pageSize={10} />)
    const counts: number[] = []
    for (let i = 0; i < 4; i++) {
      act(() => live()[0].trigger(true))
      counts.push(latest.visibleCount)
    }
    expect(counts).toEqual([20, 25, 25, 25])
    expect(latest.hasMore).toBe(false)
  })

  it('uses the same observer while pages load', () => {
    render(<Harness total={50} pageSize={10} />)
    act(() => live()[0].trigger(true))
    act(() => live()[0].trigger(true))
    expect(instances()).toHaveLength(1)
  })

  it('loadMore advances a page without waiting for the sentinel', () => {
    render(<Harness total={50} pageSize={10} />)
    act(() => latest.loadMore())
    expect(latest.visibleCount).toBe(20)
  })

  it('loadMore never goes past the total', () => {
    render(<Harness total={12} pageSize={10} />)
    act(() => latest.loadMore())
    act(() => latest.loadMore())
    expect(latest.visibleCount).toBe(12)
  })
})

describe('useInfiniteScroll — reset and data changes', () => {
  it('reset returns to the first page', () => {
    render(<Harness total={50} pageSize={10} />)
    act(() => live()[0].trigger(true))
    act(() => live()[0].trigger(true))
    expect(latest.visibleCount).toBe(30)
    act(() => latest.reset())
    expect(latest.visibleCount).toBe(10)
    expect(latest.hasMore).toBe(true)
  })

  it('keeps what is visible when the total grows', () => {
    const { rerender } = render(<Harness total={25} pageSize={10} />)
    act(() => live()[0].trigger(true))
    expect(latest.visibleCount).toBe(20)
    rerender(<Harness total={80} pageSize={10} />)
    expect(latest.visibleCount).toBe(20)
    expect(latest.hasMore).toBe(true)
  })

  it('clamps what is visible when the total shrinks', () => {
    const { rerender } = render(<Harness total={50} pageSize={10} />)
    act(() => live()[0].trigger(true))
    act(() => live()[0].trigger(true))
    expect(latest.visibleCount).toBe(30)
    rerender(<Harness total={15} pageSize={10} />)
    expect(latest.visibleCount).toBe(15)
    expect(latest.hasMore).toBe(false)
  })

  it('a larger total makes a finished list loadable again', () => {
    const { rerender } = render(<Harness total={10} pageSize={10} />)
    expect(latest.hasMore).toBe(false)
    rerender(<Harness total={30} pageSize={10} />)
    expect(latest.hasMore).toBe(true)
    act(() => live()[0].trigger(true))
    expect(latest.visibleCount).toBe(20)
  })
})

describe('useInfiniteScroll — enabled flag', () => {
  it('does not observe anything while disabled', () => {
    render(<Harness total={50} pageSize={10} enabled={false} />)
    expect(instances()).toHaveLength(0)
    expect(latest.visibleCount).toBe(10)
  })

  it('disconnects when it is switched off and observes again when switched on', () => {
    const { rerender } = render(<Harness total={50} pageSize={10} />)
    expect(live()).toHaveLength(1)

    rerender(<Harness total={50} pageSize={10} enabled={false} />)
    expect(live()).toHaveLength(0)

    rerender(<Harness total={50} pageSize={10} enabled />)
    expect(live()).toHaveLength(1)
    act(() => live()[0].trigger(true))
    expect(latest.visibleCount).toBe(20)
  })
})

describe('useInfiniteScroll — observer lifecycle', () => {
  it('replaces the observer when the inputs change and never leaves two live', () => {
    const { rerender } = render(<Harness total={50} pageSize={10} />)
    const first = instances()[0]
    rerender(<Harness total={80} pageSize={10} />)
    rerender(<Harness total={80} pageSize={20} />)

    expect(first.disconnected).toBe(true)
    expect(instances().length).toBeGreaterThan(1)
    expect(live()).toHaveLength(1)
  })

  it('disconnects the observer on unmount', () => {
    const { unmount } = render(<Harness total={50} pageSize={10} />)
    expect(live()).toHaveLength(1)
    unmount()
    expect(live()).toHaveLength(0)
  })

  it('does not observe when no element carries the sentinel ref', () => {
    renderHook(() => useInfiniteScroll({ total: 50, pageSize: 10 }))
    expect(instances()).toHaveLength(0)
  })

  it('unmounts without logging any React errors', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { unmount } = render(<Harness total={50} pageSize={10} />)
    const observer = instances()[0]
    unmount()
    expect(observer.disconnected).toBe(true)
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })
})
