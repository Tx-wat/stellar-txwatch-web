// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import ConnectivityIndicator from '@/components/ConnectivityIndicator'
import { useIsOffline } from '@/hooks/useConnectivity'
import { reportNetworkFailure, reportNetworkSuccess, setOffline } from '@/lib/connectivity'

function OfflineProbe() {
  return <span data-testid="probe">{useIsOffline() ? 'offline' : 'online'}</span>
}

afterEach(() => {
  act(() => setOffline(false))
})

describe('ConnectivityIndicator', () => {
  it('renders nothing while online', () => {
    render(<ConnectivityIndicator />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows the indicator on the offline event and hides it on online', () => {
    render(<><ConnectivityIndicator /><OfflineProbe /></>)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByRole('status')).toHaveTextContent('Offline')
    expect(screen.getByTestId('probe')).toHaveTextContent('offline')

    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByTestId('probe')).toHaveTextContent('online')
  })

  it('marks offline on a network-layer failure only when navigator reports offline', () => {
    const original = Object.getOwnPropertyDescriptor(window.navigator, 'onLine')
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true })
    render(<ConnectivityIndicator />)
    act(() => reportNetworkFailure())
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false })
    act(() => reportNetworkFailure())
    expect(screen.getByRole('status')).toHaveTextContent('Offline')

    act(() => reportNetworkSuccess())
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    if (original) Object.defineProperty(window.navigator, 'onLine', original)
  })
})
