// @vitest-environment jsdom
/**
 * ContractCard.test.tsx
 *
 * Component tests covering label/ID rendering, network badge, detail
 * link, webhook warning, highlight pulse, last-alert states, and
 * the 7-day activity sparkline (#615).
 */
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import ContractCard from '@/components/ContractCard'
import ContractHeader from '@/components/ContractHeader'
import { WatchedContract } from '@/types'

const alertState = vi.hoisted(() => ({
  count: 0,
  listeners: new Set<() => void>(),
}))
vi.mock('@/lib/storage', () => ({
  getTodayAlertCount: () => alertState.count,
  onAlertsChange: (cb: () => void) => {
    alertState.listeners.add(cb)
    return () => alertState.listeners.delete(cb)
  },
}))

// next/link needs the App Router context; render a plain anchor instead.
const mockPush = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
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

// Mock storage so sparkline has deterministic data
vi.mock('@/lib/storage', () => ({
  getDailyAlertCounts: vi.fn(() =>
    Array.from({ length: 7 }, (_, i) => ({ date: `2024-01-0${i + 1}`, count: i * 2 }))
  ),
}))

const CONTRACT_ID = 'C234567ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGH'

const baseContract: WatchedContract = {
  id: 'contract-1',
  label: 'Treasury Vault',
  contract_id: CONTRACT_ID,
  network: 'testnet',
  rules: [{ type: 'AnyTransaction' }],
  webhook_url: 'https://example.com/hook',
  created_at: 1_700_000_000_000,
  updated_at: 1_700_000_000_000,
}

describe('ContractCard', () => {
  it('renders the contract label and truncated contract ID', () => {
    render(<ContractCard contract={baseContract} />)
    expect(screen.getByText('Treasury Vault')).toBeInTheDocument()
    expect(
      screen.getByText(`${CONTRACT_ID.slice(0, 8)}...${CONTRACT_ID.slice(-8)}`)
    ).toBeInTheDocument()
  })

  it('highlights matching label and contract ID substrings (#581)', () => {
    const { container } = render(
      <ContractCard contract={baseContract} searchQuery="vault" />
    )
    expect(Array.from(container.querySelectorAll('mark')).map((el) => el.textContent)).toContain(
      'Vault'
    )

    const idMarks = render(
      <ContractCard contract={baseContract} searchQuery="234567" />
    ).container.querySelectorAll('mark')
    expect(Array.from(idMarks).map((el) => el.textContent)).toContain('234567')
  })

  it('does not add highlights without a search query', () => {
    const { container } = render(<ContractCard contract={baseContract} />)
    expect(container.querySelector('mark')).toBeNull()
  })

  it('renders the network badge', () => {
    render(<ContractCard contract={baseContract} />)
    expect(screen.getByText('Testnet')).toBeInTheDocument()
  })

  it('links to the contract detail page', () => {
    render(<ContractCard contract={baseContract} />)
    expect(screen.getByRole('link')).toHaveAttribute('href', '/contracts/contract-1')
  })

  it('shows the active rule count', () => {
    render(<ContractCard contract={baseContract} />)
    expect(screen.getByText(/active$/)).toHaveTextContent('1 rule active')
  })

  it('pluralises the rule count label', () => {
    render(
      <ContractCard
        contract={{
          ...baseContract,
          rules: [{ type: 'AnyTransaction' }, { type: 'TransactionFailed' }],
        }}
      />
    )
    expect(screen.getByText(/active$/)).toHaveTextContent('2 rules active')
  })

  it('warns when no webhook is configured', () => {
    render(<ContractCard contract={{ ...baseContract, webhook_url: '' }} />)
    expect(screen.getByText('No webhook configured')).toBeInTheDocument()
  })

  it('does not warn when a webhook is configured', () => {
    render(<ContractCard contract={baseContract} />)
    expect(screen.queryByText('No webhook configured')).not.toBeInTheDocument()
  })

  it('applies animate-pulse while highlight is true', () => {
    const { container } = render(<ContractCard contract={baseContract} highlight={true} />)
    expect(container.querySelector('.animate-pulse')).not.toBeNull()
  })

  it('does not animate when highlight is false', () => {
    const { container } = render(<ContractCard contract={baseContract} highlight={false} />)
    expect(container.querySelector('.animate-pulse')).toBeNull()
  })

  it('shows the last alert time when provided', () => {
    const ts = new Date('2024-06-01T12:00:00Z').getTime()
    render(<ContractCard contract={baseContract} lastAlertTime={ts} />)
    expect(screen.getByText(/Last alert/)).toBeInTheDocument()
    expect(screen.getByText(/Last alert/)).toHaveTextContent(
      new Date(ts).toLocaleDateString()
    )
  })

  it('shows "No alerts yet" when lastAlertTime is undefined', () => {
    render(<ContractCard contract={baseContract} />)
    expect(screen.getByText('No alerts yet')).toBeInTheDocument()
  })

  it('opens context menu with Compare action and navigates to comparison page', async () => {
    const { fireEvent } = await import('@testing-library/react')
    mockPush.mockClear()
    render(<ContractCard contract={baseContract} />)

    fireEvent.contextMenu(screen.getByText('Treasury Vault'))
    const compareBtn = screen.getByRole('menuitem', { name: /Compare/i })
    expect(compareBtn).toBeInTheDocument()

    fireEvent.click(compareBtn)
    expect(mockPush).toHaveBeenCalledWith('/contracts/compare?a=contract-1')
  })

  it('shows a Disabled badge and "rules paused" text when the contract is disabled', () => {
    render(<ContractCard contract={{ ...baseContract, enabled: false }} />)
    expect(screen.getByText('Disabled')).toBeInTheDocument()
    expect(screen.getByText(/paused/)).toBeInTheDocument()
  })

  it('does not show the Disabled badge when the contract is enabled', () => {
    render(<ContractCard contract={{ ...baseContract, enabled: true }} />)
    expect(screen.queryByText('Disabled')).toBeNull()
  })
})

describe('ContractCard webhook health badge', () => {
  const NOW = new Date('2024-06-10T12:00:00Z').getTime()
  const FRESH_AGE = 5 * 60 * 1000 // 5 minutes
  const STALE_AGE = 48 * 60 * 60 * 1000 // 48 hours

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const withOutcome = (outcome?: Partial<NonNullable<WatchedContract['webhook_test']>>) =>
    ({
      ...baseContract,
      webhook_test: outcome
        ? {
            ok: true,
            status: 200,
            tested_at: NOW - FRESH_AGE,
            ...outcome,
          }
        : undefined,
    }) as WatchedContract

  it('renders the untested variant when no outcome is stored', () => {
    render(<ContractCard contract={withOutcome()} />)
    const badge = screen.getByTestId('webhook-health-badge')
    expect(badge).toHaveAttribute('data-variant', 'untested')
    expect(badge).toHaveTextContent(/untested/i)
  })

  it('renders the ok-fresh variant for a recent successful test', () => {
    render(
      <ContractCard
        contract={withOutcome({ ok: true, status: 200, tested_at: NOW - FRESH_AGE })}
      />
    )
    const badge = screen.getByTestId('webhook-health-badge')
    expect(badge).toHaveAttribute('data-variant', 'ok-fresh')
    expect(badge).toHaveTextContent(/ok/i)
  })

  it('renders the ok-stale variant once the outcome ages past the threshold', () => {
    render(
      <ContractCard
        contract={withOutcome({ ok: true, status: 200, tested_at: NOW - STALE_AGE })}
      />
    )
    const badge = screen.getByTestId('webhook-health-badge')
    expect(badge).toHaveAttribute('data-variant', 'ok-stale')
    expect(badge).toHaveTextContent(/stale/i)
  })

  it('renders the last-failed variant for a failed test', () => {
    render(
      <ContractCard
        contract={withOutcome({ ok: false, status: 500, tested_at: NOW - FRESH_AGE })}
      />
    )
    const badge = screen.getByTestId('webhook-health-badge')
    expect(badge).toHaveAttribute('data-variant', 'last-failed')
    expect(badge).toHaveTextContent(/failed/i)
  })

  it('shows time and status in the tooltip', () => {
    const testedAt = NOW - FRESH_AGE
    render(
      <ContractCard
        contract={withOutcome({ ok: true, status: 204, tested_at: testedAt })}
      />
    )
    const badge = screen.getByTestId('webhook-health-badge')
    const tooltip = badge.getAttribute('title') ?? ''
    expect(tooltip).toContain('204')
    expect(tooltip).toContain(new Date(testedAt).toLocaleString())
  })

  it('transitions from untested to ok-fresh after a simulated successful test', () => {
    const { rerender } = render(<ContractCard contract={withOutcome()} />)
    expect(screen.getByTestId('webhook-health-badge')).toHaveAttribute(
      'data-variant',
      'untested'
    )

    rerender(
      <ContractCard
        contract={withOutcome({ ok: true, status: 200, tested_at: NOW })}
      />
    )
    expect(screen.getByTestId('webhook-health-badge')).toHaveAttribute(
      'data-variant',
      'ok-fresh'
    )
  })

  it('transitions from ok-fresh to last-failed after a simulated failed test', () => {
    const { rerender } = render(
      <ContractCard
        contract={withOutcome({ ok: true, status: 200, tested_at: NOW - FRESH_AGE })}
      />
    )
    expect(screen.getByTestId('webhook-health-badge')).toHaveAttribute(
      'data-variant',
      'ok-fresh'
    )

    rerender(
      <ContractCard
        contract={withOutcome({ ok: false, status: 502, tested_at: NOW })}
      />
    )
    expect(screen.getByTestId('webhook-health-badge')).toHaveAttribute(
      'data-variant',
      'last-failed'
    )
  })

  it('transitions from ok-fresh to ok-stale as the outcome ages', () => {
    const { rerender } = render(
      <ContractCard
        contract={withOutcome({ ok: true, status: 200, tested_at: NOW - FRESH_AGE })}
      />
    )
    expect(screen.getByTestId('webhook-health-badge')).toHaveAttribute(
      'data-variant',
      'ok-fresh'
    )

    vi.setSystemTime(NOW + STALE_AGE)
    rerender(
      <ContractCard
        contract={withOutcome({ ok: true, status: 200, tested_at: NOW - FRESH_AGE })}
      />
    )
    expect(screen.getByTestId('webhook-health-badge')).toHaveAttribute(
      'data-variant',
      'ok-stale'
    )
  })
})

describe('webhook health badge network guard', () => {
  const NOW = new Date('2024-06-10T12:00:00Z').getTime()

  it('performs no network requests when rendering cards and headers with stored outcomes', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const contract = {
      ...baseContract,
      webhook_test: { ok: true, status: 200, tested_at: NOW - 60_000 },
    } as WatchedContract

    render(<ContractCard contract={contract} />)
    render(<ContractHeader contract={contract} />)

    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })
})

describe('ContractCard today alert badge', () => {
  beforeEach(() => {
    alertState.count = 0
    alertState.listeners.clear()
  })

  it('hides the badge when there are no alerts today', () => {
    render(<ContractCard contract={baseContract} />)
    expect(screen.queryByTestId('today-alert-badge')).not.toBeInTheDocument()
  })

  it('shows today\'s alert count', () => {
    alertState.count = 3
    render(<ContractCard contract={baseContract} />)
    expect(screen.getByTestId('today-alert-badge')).toHaveTextContent('3')
    expect(screen.getByLabelText('3 alerts today')).toBeInTheDocument()
  })

  it('uses the singular label for one alert and caps large counts', () => {
    alertState.count = 1
    const { unmount } = render(<ContractCard contract={baseContract} />)
    expect(screen.getByLabelText('1 alert today')).toBeInTheDocument()
    unmount()
    alertState.count = 250
    render(<ContractCard contract={baseContract} />)
    expect(screen.getByTestId('today-alert-badge')).toHaveTextContent('99+')
  })

  it('updates when alerts change and unsubscribes on unmount', () => {
    const { unmount } = render(<ContractCard contract={baseContract} />)
    expect(screen.queryByTestId('today-alert-badge')).not.toBeInTheDocument()
    act(() => {
      alertState.count = 2
      alertState.listeners.forEach((cb) => cb())
    })
    expect(screen.getByTestId('today-alert-badge')).toHaveTextContent('2')
    unmount()
    expect(alertState.listeners.size).toBe(0)
  })

  it('shows the total alert count badge, muted at zero (#200)', () => {
    const { rerender } = render(<ContractCard contract={baseContract} alertCount={42} />)
    expect(screen.getByTestId('total-alert-badge')).toHaveTextContent('Alerts: 42')
    expect(screen.getByTestId('total-alert-badge')).toHaveClass('text-indigo-300')

    rerender(<ContractCard contract={baseContract} />)
    expect(screen.getByTestId('total-alert-badge')).toHaveTextContent('Alerts: 0')
    expect(screen.getByTestId('total-alert-badge')).toHaveClass('text-zinc-500')
  })
})
