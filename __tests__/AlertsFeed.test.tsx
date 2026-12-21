// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import GlobalAlertsPage from '@/app/alerts/page'
import type { AlertPayload } from '@/types'

const mockReplace = vi.fn()
let mockSearchParams = new URLSearchParams()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: mockReplace }),
  useSearchParams: () => mockSearchParams,
}))

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
    [key: string]: unknown
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock('@/hooks/useContracts', () => ({
  useContracts: () => ({ contracts: [] }),
}))

function makeAlert(overrides: Partial<AlertPayload> & { timestamp: number }): AlertPayload {
  return {
    label: 'Contract',
    contract_id: 'C1',
    network: 'testnet',
    rule_triggered: 'AnyTransaction',
    transaction_hash: `tx-${overrides.timestamp}`,
    horizon_link: 'https://horizon-testnet.stellar.org/transactions/tx',
    ...overrides,
  }
}

let alertsFixture: AlertPayload[] = []

vi.mock('@/lib/storage', () => ({
  getAllAlerts: () => alertsFixture,
  onAlertsChange: () => () => {},
}))

describe('GlobalAlertsPage', () => {
  beforeEach(() => {
    mockSearchParams = new URLSearchParams()
    mockReplace.mockClear()
    const now = Date.now()
    alertsFixture = [
      makeAlert({ timestamp: now - 1000, rule_triggered: 'LargeTransfer' }),
      makeAlert({ timestamp: now - 2000, rule_triggered: 'LargeTransfer' }),
      makeAlert({ timestamp: now - 3000, rule_triggered: 'AnyTransaction' }),
    ]
  })

  it('restores filters from URL params on mount (#738)', () => {
    mockSearchParams = new URLSearchParams('network=testnet&ruleType=LargeTransfer&sort=asc&pageSize=50')
    render(<GlobalAlertsPage />)

    const ruleTypeSelect = screen.getByLabelText('Rule type:') as HTMLSelectElement
    expect(ruleTypeSelect.value).toBe('LargeTransfer')
    const sortSelect = screen.getByLabelText('Sort:') as HTMLSelectElement
    expect(sortSelect.value).toBe('asc')
    const pageSizeSelect = screen.getByLabelText('Per page:') as HTMLSelectElement
    expect(pageSizeSelect.value).toBe('50')
  })

  it('writes filter changes back to the URL (#738)', () => {
    render(<GlobalAlertsPage />)
    mockReplace.mockClear()

    fireEvent.change(screen.getByLabelText('Rule type:'), { target: { value: 'LargeTransfer' } })

    expect(mockReplace).toHaveBeenCalled()
    const lastCall = mockReplace.mock.calls.at(-1)?.[0] as string
    expect(lastCall).toContain('ruleType=LargeTransfer')
  })

  it('derives rule-type filter options with per-type counts from loaded alerts (#736)', () => {
    render(<GlobalAlertsPage />)
    const select = screen.getByLabelText('Rule type:')
    expect(select).toHaveTextContent('Large Transfer (2)')
    expect(select).toHaveTextContent('Any Transaction (1)')
  })

  it('filters by rule type', () => {
    render(<GlobalAlertsPage />)
    fireEvent.change(screen.getByLabelText('Rule type:'), { target: { value: 'LargeTransfer' } })
    expect(screen.getByTestId('range-result-count')).toHaveTextContent('2 alerts in range')
  })

  it('narrows by date-range preset (#735)', () => {
    const now = Date.now()
    alertsFixture = [
      makeAlert({ timestamp: now - 1000 }), // within 24h
      makeAlert({ timestamp: now - 10 * 24 * 60 * 60 * 1000 }), // 10 days ago, outside 24h/7d but within 30d
    ]
    render(<GlobalAlertsPage />)
    expect(screen.getByTestId('range-result-count')).toHaveTextContent('2 alerts in range')

    fireEvent.change(screen.getByLabelText('Range:'), { target: { value: '24h' } })
    expect(screen.getByTestId('range-result-count')).toHaveTextContent('1 alert in range')

    fireEvent.change(screen.getByLabelText('Range:'), { target: { value: '30d' } })
    expect(screen.getByTestId('range-result-count')).toHaveTextContent('2 alerts in range')
  })

  it('paginates with a count footer and resets to page 1 on filter change (#737)', () => {
    const now = Date.now()
    alertsFixture = Array.from({ length: 30 }, (_, i) => makeAlert({ timestamp: now - i * 1000 }))
    render(<GlobalAlertsPage />)

    expect(screen.getByTestId('pagination-count')).toHaveTextContent('Showing 1–25 of 30')

    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByTestId('pagination-count')).toHaveTextContent('Showing 26–30 of 30')

    // Changing a filter should reset back to page 1.
    fireEvent.change(screen.getByLabelText('Sort:'), { target: { value: 'asc' } })
    expect(screen.getByTestId('pagination-count')).toHaveTextContent('Showing 1–25 of 30')
  })

  it('renders a 5,000-alert feed within a documented time budget (#737)', () => {
    const now = Date.now()
    alertsFixture = Array.from({ length: 5000 }, (_, i) => makeAlert({ timestamp: now - i * 1000 }))

    const start = performance.now()
    render(<GlobalAlertsPage />)
    const elapsed = performance.now() - start

    // Pagination bounds the DOM to one page's worth of rows regardless of
    // total alert count, so render time should stay well under 1s even for
    // a large synthetic history. This is a guard against regressing back to
    // unbounded rendering, not a precise perf benchmark.
    expect(elapsed).toBeLessThan(1000)
    expect(screen.getByTestId('pagination-count')).toHaveTextContent('Showing 1–25 of 5000')
  })
})
