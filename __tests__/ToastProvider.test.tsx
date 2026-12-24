// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { ToastProvider, useToast } from '@/components/ToastProvider'

function Trigger({ count }: { count: number }) {
  const { addToast } = useToast()
  return (
    <button
      onClick={() => {
        for (let i = 0; i < count; i++) addToast(`Message ${i}`, 'info', 0)
      }}
    >
      Fire
    </button>
  )
}

describe('ToastProvider', () => {
  it('limits visible toasts to 3 and keeps the most recent ones', () => {
    render(
      <ToastProvider>
        <Trigger count={5} />
      </ToastProvider>
    )
    act(() => {
      screen.getByText('Fire').click()
    })
    const items = screen.getAllByRole('status')
    expect(items).toHaveLength(3)
    expect(screen.getByText('Message 4')).toBeInTheDocument()
    expect(screen.queryByText('Message 0')).not.toBeInTheDocument()
  })

  it('shows a dismiss all button only when more than one toast is visible', () => {
    render(
      <ToastProvider>
        <Trigger count={1} />
      </ToastProvider>
    )
    act(() => {
      screen.getByText('Fire').click()
    })
    expect(screen.queryByText('Dismiss all')).not.toBeInTheDocument()
  })

  it('dismiss all clears every visible toast', () => {
    render(
      <ToastProvider>
        <Trigger count={3} />
      </ToastProvider>
    )
    act(() => {
      screen.getByText('Fire').click()
    })
    expect(screen.getAllByRole('status')).toHaveLength(3)
    act(() => {
      screen.getByText('Dismiss all').click()
    })
    expect(screen.queryAllByRole('status')).toHaveLength(0)
  })
})

describe('ToastProvider live-region semantics (#756)', () => {
  function Fire({ messages }: { messages: { text: string; type: 'success' | 'error' | 'info' }[] }) {
    const { addToast } = useToast()
    return (
      <button onClick={() => messages.forEach((m) => addToast(m.text, m.type, 0))}>Fire</button>
    )
  }

  it('exposes a labelled notifications region that is not itself a live region', () => {
    render(
      <ToastProvider>
        <Fire messages={[{ text: 'Saved', type: 'success' }]} />
      </ToastProvider>
    )
    act(() => {
      screen.getByText('Fire').click()
    })
    const region = screen.getByRole('region', { name: 'Notifications' })
    expect(region).not.toHaveAttribute('aria-live')
  })

  it('announces confirmations politely and failures assertively', () => {
    render(
      <ToastProvider>
        <Fire
          messages={[
            { text: 'Contract saved', type: 'success' },
            { text: 'Webhook failed', type: 'error' },
          ]}
        />
      </ToastProvider>
    )
    act(() => {
      screen.getByText('Fire').click()
    })
    const polite = screen.getByText('Contract saved').closest('[role]')!
    expect(polite).toHaveAttribute('role', 'status')
    expect(polite).toHaveAttribute('aria-live', 'polite')
    expect(polite).toHaveAttribute('aria-atomic', 'true')

    const assertive = screen.getByText('Webhook failed').closest('[role]')!
    expect(assertive).toHaveAttribute('role', 'alert')
    expect(assertive).toHaveAttribute('aria-live', 'assertive')
  })

  it('keeps toasts in stacking order and dismissing one leaves the others untouched', () => {
    render(
      <ToastProvider>
        <Fire
          messages={[
            { text: 'First', type: 'info' },
            { text: 'Second', type: 'info' },
          ]}
        />
      </ToastProvider>
    )
    act(() => {
      screen.getByText('Fire').click()
    })
    const region = screen.getByRole('region', { name: 'Notifications' })
    const order = Array.from(region.querySelectorAll('[data-toast-type]')).map((el) =>
      el.textContent?.includes('First') ? 'First' : 'Second'
    )
    expect(order).toEqual(['First', 'Second'])

    const second = screen.getByText('Second').closest('[data-toast-type]')!
    act(() => {
      screen.getAllByLabelText('Dismiss notification')[0]!.click()
    })
    // The surviving toast is the same DOM node: it is not re-rendered as a new announcement.
    expect(screen.getByText('Second').closest('[data-toast-type]')).toBe(second)
    expect(screen.queryByText('First')).not.toBeInTheDocument()
  })
})
