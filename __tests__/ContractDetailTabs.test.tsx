import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ContractDetailPage from '@/app/contracts/[id]/page'
import * as storage from '@/lib/storage'

const pushMock = vi.fn()
const replaceMock = vi.fn()
let currentTabParam: string | null = null

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock, refresh: vi.fn() }),
  usePathname: () => '/contracts/CABCDEF',
  useSearchParams: () => ({
    get: (key: string) => (key === 'tab' ? currentTabParam : null),
    toString: () => (currentTabParam ? `tab=${encodeURIComponent(currentTabParam)}` : ''),
  }),
}))

const CONTRACT = {
  contract_id: 'CABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXYZ2',
  label: 'Test Contract',
  network: 'testnet' as const,
  webhook_url: 'https://example.com/webhook',
  created_at: Date.now(),
  rules: [],
  enabled: true,
}

describe('ContractDetailPage tab navigation (issue #779)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    currentTabParam = null
    vi.spyOn(storage, 'getContract').mockReturnValue(CONTRACT as any)
    vi.spyOn(storage, 'getAlerts').mockReturnValue([])
  })

  it('renders a tablist with Overview, Alert Rules, and Webhook History', () => {
    render(<ContractDetailPage params={{ id: 'CABCDEF' }} />)
    expect(screen.getByRole('tablist', { name: /contract detail sections/i })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Alert Rules' })).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByRole('tab', { name: 'Webhook History' })).toHaveAttribute('aria-selected', 'false')
  })

  it('deep link opens the requested tab from ?tab= query param', () => {
    currentTabParam = 'rules'
    render(<ContractDetailPage params={{ id: 'CABCDEF' }} />)
    expect(screen.getByRole('tab', { name: 'Alert Rules' })).toHaveAttribute('aria-selected', 'true')
    expect(document.getElementById('contract-tabpanel-rules')).not.toHaveAttribute('hidden')
    expect(document.getElementById('contract-tabpanel-overview')).toHaveAttribute('hidden')
  })

  it('invalid tab param falls back safely to Overview', () => {
    currentTabParam = 'not-a-real-tab'
    render(<ContractDetailPage params={{ id: 'CABCDEF' }} />)
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
    expect(document.getElementById('contract-tabpanel-overview')).not.toHaveAttribute('hidden')
  })

  it('clicking a tab pushes the tab query param (direct navigation)', () => {
    render(<ContractDetailPage params={{ id: 'CABCDEF' }} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Alert Rules' }))
    expect(pushMock).toHaveBeenCalledWith('/contracts/CABCDEF?tab=rules', { scroll: false })
  })

  it('supports ArrowRight/ArrowLeft keyboard navigation between tabs', () => {
    render(<ContractDetailPage params={{ id: 'CABCDEF' }} />)
    const overviewTab = screen.getByRole('tab', { name: 'Overview' })
    fireEvent.keyDown(overviewTab, { key: 'ArrowRight' })
    expect(pushMock).toHaveBeenCalledWith('/contracts/CABCDEF?tab=rules', { scroll: false })
  })

  it('back/forward restores prior tab state when query param changes', () => {
    currentTabParam = 'rules'
    const { rerender } = render(<ContractDetailPage params={{ id: 'CABCDEF' }} />)
    expect(screen.getByRole('tab', { name: 'Alert Rules' })).toHaveAttribute('aria-selected', 'true')

    // Simulate browser back restoring the previous URL (no tab param).
    currentTabParam = null
    rerender(<ContractDetailPage params={{ id: 'CABCDEF' }} />)
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
    expect(document.getElementById('contract-tabpanel-overview')).not.toHaveAttribute('hidden')
  })
})
