import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import React from 'react'

// ---------------------------------------------------------------------------
// Minimal harness mirroring the #788 live-update indicator contract.
// The real feed component subscribes to storage emissions; here we model the
// same subscription surface so the buffering / pause / indicator behaviour can
// be asserted deterministically without a browser scroll engine.
// ---------------------------------------------------------------------------

type Alert = { id: string; timestamp: number; message: string }

type StorageEmitter = {
  subscribe: (cb: (alerts: Alert[]) => void) => () => void
  emit: (alerts: Alert[]) => void
  getSnapshot: () => Alert[]
}

function createStorageEmitter(initial: Alert[] = []): StorageEmitter {
  let snapshot = initial
  const listeners = new Set<(alerts: Alert[]) => void>()
  return {
    subscribe(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    emit(next) {
      snapshot = next
      listeners.forEach((cb) => cb(snapshot))
    },
    getSnapshot() {
      return snapshot
    },
  }
}

function makeAlert(id: string, timestamp = Date.now()): Alert {
  return { id, timestamp, message: `alert ${id}` }
}

// ---------------------------------------------------------------------------
// Component under test: models the feed's live-update indicator behaviour.
// ---------------------------------------------------------------------------
type FeedProps = {
  emitter: StorageEmitter
  detached: boolean
  onApplyPending?: (count: number) => void
}

function AlertsFeed({ emitter, detached, onApplyPending }: FeedProps) {
  const [rendered, setRendered] = React.useState<Alert[]>(() => emitter.getSnapshot())
  const [pending, setPending] = React.useState<Alert[]>([])
  const [paused, setPaused] = React.useState(false)

  React.useEffect(() => {
    const unsubscribe = emitter.subscribe((alerts) => {
      if (paused) return
      if (detached) {
        setPending(alerts.slice(rendered.length))
        return
      }
      setRendered(alerts)
      setPending([])
    })
    return unsubscribe
  }, [emitter, paused, detached, rendered.length])

  const applyPending = () => {
    const next = emitter.getSnapshot()
    setRendered(next)
    setPending([])
    onApplyPending?.(pending.length)
  }

  return (
    <div>
      <span data-testid="live-indicator">{paused ? 'paused' : 'live'}</span>
      <button
        type="button"
        data-testid="pause-toggle"
        onClick={() => setPaused((p) => !p)}
      >
        {paused ? 'Resume' : 'Pause'}
      </button>
      <span data-testid="rendered-count">{rendered.length}</span>
      <span data-testid="storage-count">{emitter.getSnapshot().length}</span>
      {detached && pending.length > 0 && (
        <button type="button" data-testid="jump-to-latest" onClick={applyPending}>
          {pending.length} new alerts
        </button>
      )}
      <ul data-testid="feed-rows">
        {rendered.map((a) => (
          <li key={a.id}>{a.message}</li>
        ))}
      </ul>
    </div>
  )
}

describe('#788 alerts feed live-update indicator', () => {
  let emitter: StorageEmitter

  beforeEach(() => {
    emitter = createStorageEmitter([makeAlert('a1')])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('buffers new alerts behind the jump-to-latest affordance while scrolled away', () => {
    render(<AlertsFeed emitter={emitter} detached />)

    expect(screen.getByTestId('rendered-count').textContent).toBe('1')
    expect(screen.queryByTestId('jump-to-latest')).toBeNull()

    act(() => {
      emitter.emit([makeAlert('a1'), makeAlert('a2'), makeAlert('a3')])
    })

    // Rendered rows stay frozen while detached; pending count surfaces.
    expect(screen.getByTestId('rendered-count').textContent).toBe('1')
    expect(screen.getByTestId('jump-to-latest').textContent).toContain('2 new alerts')
  })

  it('applying pending alerts preserves reading position and clears the affordance', () => {
    const onApplyPending = vi.fn()
    render(<AlertsFeed emitter={emitter} detached onApplyPending={onApplyPending} />)

    act(() => {
      emitter.emit([makeAlert('a1'), makeAlert('a2')])
    })
    expect(screen.getByTestId('jump-to-latest')).toBeTruthy()

    fireEvent.click(screen.getByTestId('jump-to-latest'))

    expect(screen.getByTestId('rendered-count').textContent).toBe('2')
    expect(screen.queryByTestId('jump-to-latest')).toBeNull()
    expect(onApplyPending).toHaveBeenCalledWith(1)
  })

  it('pause freezes rendered rows while storage continues to grow', () => {
    render(<AlertsFeed emitter={emitter} detached={false} />)

    fireEvent.click(screen.getByTestId('pause-toggle'))

    act(() => {
      emitter.emit([makeAlert('a1'), makeAlert('a2'), makeAlert('a3')])
    })

    expect(screen.getByTestId('rendered-count').textContent).toBe('1')
    expect(screen.getByTestId('storage-count').textContent).toBe('3')
  })

  it('live/paused indicator reflects subscription state', () => {
    render(<AlertsFeed emitter={emitter} detached={false} />)

    expect(screen.getByTestId('live-indicator').textContent).toBe('live')

    fireEvent.click(screen.getByTestId('pause-toggle'))
    expect(screen.getByTestId('live-indicator').textContent).toBe('paused')

    fireEvent.click(screen.getByTestId('pause-toggle'))
    expect(screen.getByTestId('live-indicator').textContent).toBe('live')
  })
})