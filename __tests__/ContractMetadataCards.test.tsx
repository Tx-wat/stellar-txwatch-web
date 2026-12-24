// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, waitFor, within } from '@testing-library/react'
import ContractMetadataCards from '@/components/ContractMetadataCards'
import { formatDate } from '@/lib/format'
import { CONTRACT_ID, makeAlert, makeContract } from './fixtures/contracts'

const fetchNativeBalance = vi.hoisted(() => vi.fn())
vi.mock('@/lib/stellar', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/stellar')>()),
  fetchNativeBalance,
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** The card (the element that holds the heading and its value) for a given heading. */
const card = (heading: string) => screen.getByText(heading).closest('div.rounded-xl') as HTMLElement

const DAY = 24 * 60 * 60 * 1000

beforeEach(() => {
  fetchNativeBalance.mockReset().mockResolvedValue('100.0000000')
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    configurable: true,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ContractMetadataCards — webhook URL', () => {
  it('shows the webhook URL as a link that opens in a new tab', () => {
    render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    const link = screen.getByRole('link', { name: 'https://example.com/webhook' })
    expect(link).toHaveAttribute('href', 'https://example.com/webhook')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')).toMatch(/noopener/)
  })

  it('copies the webhook URL', async () => {
    render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    await act(async () => {
      fireEvent.click(within(card('Webhook URL')).getByTitle('Copy to clipboard'))
    })
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('https://example.com/webhook')
  })
})

describe('ContractMetadataCards — registered', () => {
  it('shows the registration date and time', () => {
    const contract = makeContract({ created_at: Date.UTC(2026, 0, 15, 9, 30) })
    render(<ContractMetadataCards contract={contract} alerts={[]} />)
    const registered = card('Registered')
    expect(registered).toHaveTextContent(formatDate(contract.created_at))
    expect(registered).toHaveTextContent(new Date(contract.created_at).toLocaleTimeString())
  })
})

describe('ContractMetadataCards — alerts', () => {
  it('says there are no alerts yet when the list is empty', () => {
    render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    expect(screen.getByText('Total Alerts')).toBeInTheDocument()
    expect(screen.getByText('No alerts yet')).toBeInTheDocument()
    expect(screen.queryByText('Last Alert')).not.toBeInTheDocument()
  })

  it('shows the date and time of the first alert in the list as the last alert', () => {
    const newest = Date.UTC(2026, 5, 20, 8, 15)
    const older = newest - 40 * DAY
    render(
      <ContractMetadataCards
        contract={makeContract({ created_at: newest - 90 * DAY })}
        alerts={[makeAlert({ timestamp: newest }), makeAlert({ timestamp: older, transaction_hash: 'b'.repeat(64) })]}
      />,
    )
    const last = card('Last Alert')
    expect(screen.queryByText('Total Alerts')).not.toBeInTheDocument()
    expect(last).toHaveTextContent(formatDate(newest))
    expect(last).toHaveTextContent(new Date(newest).toLocaleTimeString())
    expect(last).not.toHaveTextContent(formatDate(older))
  })
})

describe('ContractMetadataCards — XLM balance', () => {
  it('asks for the balance of this contract on its network', async () => {
    render(<ContractMetadataCards contract={makeContract({ network: 'mainnet' })} alerts={[]} />)
    await waitFor(() => expect(fetchNativeBalance).toHaveBeenCalledTimes(1))
    expect(fetchNativeBalance).toHaveBeenCalledWith('mainnet', CONTRACT_ID)
  })

  it('shows a placeholder, not a number, while the balance loads', () => {
    fetchNativeBalance.mockReturnValue(new Promise(() => {}))
    const { container } = render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    // Only the heading: no value, no "Not available" message.
    expect(card('XLM Balance').textContent).toBe('XLM Balance')
    expect(container.querySelector('.animate-pulse')).toHaveAttribute('aria-hidden', 'true')
  })

  it('shows the balance once it arrives', async () => {
    fetchNativeBalance.mockResolvedValue('1234.5000000')
    const { container } = render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    expect(await screen.findByText('1234.5000000 XLM')).toBeInTheDocument()
    expect(container.querySelector('.animate-pulse')).toBeNull()
  })

  it('says the balance is not available when there is none for the address', async () => {
    fetchNativeBalance.mockResolvedValue(null)
    render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    expect(await screen.findByText('Not available for this address')).toBeInTheDocument()
  })

  it('says the balance is not available when the lookup fails', async () => {
    fetchNativeBalance.mockRejectedValue(new Error('network down'))
    render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    expect(await screen.findByText('Not available for this address')).toBeInTheDocument()
  })

  it('looks the balance up again for a different contract and shows the loading state in between', async () => {
    const second = deferred<string | null>()
    fetchNativeBalance.mockResolvedValueOnce('10.0000000').mockReturnValueOnce(second.promise)

    const { rerender, container } = render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    expect(await screen.findByText('10.0000000 XLM')).toBeInTheDocument()

    rerender(
      <ContractMetadataCards
        contract={makeContract({ id: 'contract-2', network: 'mainnet', contract_id: `C${'A'.repeat(55)}` })}
        alerts={[]}
      />,
    )
    await waitFor(() => expect(container.querySelector('.animate-pulse')).not.toBeNull())
    expect(screen.queryByText('10.0000000 XLM')).not.toBeInTheDocument()
    expect(fetchNativeBalance).toHaveBeenLastCalledWith('mainnet', `C${'A'.repeat(55)}`)

    await act(async () => second.resolve('20.0000000'))
    expect(await screen.findByText('20.0000000 XLM')).toBeInTheDocument()
  })

  it('does not look the balance up again when only the alerts change', async () => {
    const { rerender } = render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    await screen.findByText('100.0000000 XLM')
    rerender(<ContractMetadataCards contract={makeContract()} alerts={[makeAlert()]} />)
    expect(fetchNativeBalance).toHaveBeenCalledTimes(1)
  })

  it('ignores an answer for a contract that is no longer shown', async () => {
    const stale = deferred<string | null>()
    fetchNativeBalance.mockReturnValueOnce(stale.promise).mockResolvedValueOnce('99.0000000')

    const { rerender } = render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    rerender(<ContractMetadataCards contract={makeContract({ id: 'contract-2', network: 'futurenet' })} alerts={[]} />)
    expect(await screen.findByText('99.0000000 XLM')).toBeInTheDocument()

    await act(async () => stale.resolve('1.0000000'))
    expect(screen.getByText('99.0000000 XLM')).toBeInTheDocument()
    expect(screen.queryByText('1.0000000 XLM')).not.toBeInTheDocument()
  })

  it('does not update after unmount', async () => {
    const pending = deferred<string | null>()
    fetchNativeBalance.mockReturnValue(pending.promise)
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})

    const { unmount } = render(<ContractMetadataCards contract={makeContract()} alerts={[]} />)
    unmount()
    await act(async () => pending.resolve('5.0000000'))

    expect(error).not.toHaveBeenCalled()
  })
})
