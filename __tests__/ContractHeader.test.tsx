// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import ContractHeader from '@/components/ContractHeader'
import { explorerContractUrl, truncateId } from '@/lib/stellar'
import type { Network } from '@/types'
import { CONTRACT_ID, CONTRACT_ID_TRUNCATED, makeContract } from './fixtures/contracts'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}))

// The QR renderer is not what is under test; a stand-in that exposes its props is enough.
vi.mock('@/components/ContractQrModal', () => ({
  default: ({ value, label, onClose }: { value: string; label: string; onClose: () => void }) => (
    <div role="dialog" aria-label={`QR code for ${label}`} data-value={value}>
      <button type="button" onClick={onClose}>
        Close QR
      </button>
    </div>
  ),
}))

const writeText = vi.fn()

function renderHeader(overrides: Partial<React.ComponentProps<typeof ContractHeader>> = {}) {
  const handlers = { onEditDetails: vi.fn(), onEditRules: vi.fn(), onDelete: vi.fn() }
  const utils = render(<ContractHeader contract={makeContract()} {...handlers} {...overrides} />)
  return { ...utils, ...handlers }
}

beforeEach(() => {
  push.mockClear()
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ContractHeader — title and network', () => {
  it('shows the contract label as the page heading', () => {
    renderHeader()
    expect(screen.getByRole('heading', { level: 1, name: 'Production DEX' })).toBeInTheDocument()
  })

  it.each([
    ['mainnet', 'Mainnet', 'text-emerald-400', 'border-emerald-500/30'],
    ['testnet', 'Testnet', 'text-yellow-400', 'border-yellow-500/30'],
    ['futurenet', 'Futurenet', 'text-purple-400', 'border-purple-500/30'],
  ] as [Network, string, string, string][])('shows a %s badge with its styling hooks', (network, text, textClass, borderClass) => {
    renderHeader({ contract: makeContract({ network }) })
    const badge = screen.getByText(text)
    expect(badge).toHaveClass(textClass, borderClass)
  })
})

describe('ContractHeader — contract id', () => {
  it('shows the truncated id as a link to the explorer', () => {
    renderHeader()
    const link = screen.getByRole('link', { name: CONTRACT_ID_TRUNCATED })
    expect(link).toHaveTextContent(truncateId(CONTRACT_ID, 12))
    expect(link).toHaveAttribute('href', explorerContractUrl('testnet', CONTRACT_ID))
  })

  it('opens the explorer in a new tab without leaking the opener', () => {
    renderHeader()
    const link = screen.getByRole('link', { name: CONTRACT_ID_TRUNCATED })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')).toMatch(/noopener/)
    expect(link.getAttribute('rel')).toMatch(/noreferrer/)
  })

  it.each(['mainnet', 'testnet', 'futurenet'] as Network[])('links to the %s explorer page', (network) => {
    renderHeader({ contract: makeContract({ network }) })
    expect(screen.getByRole('link', { name: CONTRACT_ID_TRUNCATED })).toHaveAttribute(
      'href',
      explorerContractUrl(network, CONTRACT_ID),
    )
  })

  it('copies the full contract id, not the truncated one', async () => {
    renderHeader()
    await act(async () => {
      fireEvent.click(screen.getByTitle('Copy to clipboard'))
    })
    expect(writeText).toHaveBeenCalledWith(CONTRACT_ID)
  })
})

describe('ContractHeader — navigation', () => {
  it('goes back to the contract list', () => {
    renderHeader()
    fireEvent.click(screen.getByRole('button', { name: 'Back to contracts' }))
    expect(push).toHaveBeenCalledWith('/contracts')
  })
})

describe('ContractHeader — actions', () => {
  it('calls only the matching handler for each action', () => {
    const { onEditDetails, onEditRules, onDelete } = renderHeader()

    fireEvent.click(screen.getByRole('button', { name: 'Edit Details' }))
    expect([onEditDetails, onEditRules, onDelete].map((fn) => fn.mock.calls.length)).toEqual([1, 0, 0])

    fireEvent.click(screen.getByRole('button', { name: 'Edit Rules' }))
    expect([onEditDetails, onEditRules, onDelete].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 0])

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect([onEditDetails, onEditRules, onDelete].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 1])
  })

  it('marks Delete as the destructive action', () => {
    renderHeader()
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('text-red-400', 'border-red-800')
  })

  it('keeps the onboarding tour hook on Edit Rules', () => {
    renderHeader()
    expect(screen.getByRole('button', { name: 'Edit Rules' })).toHaveAttribute('data-tour-configure-rules')
  })
})

describe('ContractHeader — share link', () => {
  it('copies the current page address', async () => {
    renderHeader()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    })
    expect(writeText).toHaveBeenCalledWith(window.location.href)
  })

  it('confirms the copy and then goes back to "Share" after two seconds', async () => {
    vi.useFakeTimers()
    renderHeader()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    })
    expect(screen.getByRole('button', { name: '✓ Copied' })).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1999)
    })
    expect(screen.getByRole('button', { name: '✓ Copied' })).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument()
  })

  it('stays quiet when the clipboard is unavailable', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    renderHeader()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share' }))
    })
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument()
  })

  it('describes what Share does in its tooltip', () => {
    renderHeader()
    expect(screen.getByRole('button', { name: 'Share' })).toHaveAttribute('title', 'Copy link to this contract')
  })
})

describe('ContractHeader — QR code', () => {
  it('is closed to start with', () => {
    renderHeader()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens for this contract and closes again', () => {
    renderHeader()
    fireEvent.click(screen.getByRole('button', { name: 'QR code' }))
    const dialog = screen.getByRole('dialog', { name: 'QR code for Production DEX' })
    expect(dialog).toHaveAttribute('data-value', CONTRACT_ID)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close QR' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
