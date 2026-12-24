// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ContractExpiryBanner from '@/components/ContractExpiryBanner'
import {
  CONTRACT_TTL_DOCS_URL,
  EXPIRY_WARNING_LEDGERS,
  isNearExpiry,
  estimateExpiryDate,
} from '@/lib/contractExpiry'

describe('isNearExpiry', () => {
  it('is true at the threshold and below, including expired', () => {
    expect(isNearExpiry(1000 + EXPIRY_WARNING_LEDGERS, 1000)).toBe(true)
    expect(isNearExpiry(1000 + 10, 1000)).toBe(true)
    expect(isNearExpiry(900, 1000)).toBe(true)
  })

  it('is false just beyond the threshold', () => {
    expect(isNearExpiry(1000 + EXPIRY_WARNING_LEDGERS + 1, 1000)).toBe(false)
  })
})

describe('estimateExpiryDate', () => {
  it('uses 5 seconds per ledger', () => {
    expect(estimateExpiryDate(1200, 1000, 0).getTime()).toBe(200 * 5 * 1000)
  })
})

describe('ContractExpiryBanner', () => {
  it('renders the warning with a docs link when near expiry', () => {
    render(<ContractExpiryBanner liveUntilLedgerSeq={1500} currentLedger={1000} />)
    expect(screen.getByTestId('expiry-warning-banner')).toHaveTextContent('500 ledgers')
    expect(screen.getByRole('link')).toHaveAttribute('href', CONTRACT_TTL_DOCS_URL)
  })

  it('says the instance expired when past its live-until ledger', () => {
    render(<ContractExpiryBanner liveUntilLedgerSeq={900} currentLedger={1000} />)
    expect(screen.getByTestId('expiry-warning-banner')).toHaveTextContent('has expired')
  })

  it('renders nothing when far from expiry or data is missing', () => {
    const { container, rerender } = render(
      <ContractExpiryBanner liveUntilLedgerSeq={1000 + EXPIRY_WARNING_LEDGERS + 5} currentLedger={1000} />
    )
    expect(container).toBeEmptyDOMElement()
    rerender(<ContractExpiryBanner liveUntilLedgerSeq={null} currentLedger={1000} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<ContractExpiryBanner liveUntilLedgerSeq={1500} currentLedger={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('ContractExpiryBanner actions (#784)', () => {
  const CONTRACT_ID = 'CABC123CONTRACTID'
  const NETWORK = 'testnet'

  let writeText: ReturnType<typeof vi.fn>

  beforeEach(() => {
    writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('links to the contract detail route', () => {
    render(
      <ContractExpiryBanner
        liveUntilLedgerSeq={1500}
        currentLedger={1000}
        contractId={CONTRACT_ID}
        network={NETWORK}
      />
    )
    const viewLink = screen.getByRole('link', { name: /view contract/i })
    expect(viewLink).toHaveAttribute('href', `/contracts/${CONTRACT_ID}`)
  })

  it('copies a renewal snippet with contract id, network and remaining ledgers resolved', async () => {
    render(
      <ContractExpiryBanner
        liveUntilLedgerSeq={1500}
        currentLedger={1000}
        contractId={CONTRACT_ID}
        network={NETWORK}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /copy renewal snippet/i }))

    expect(writeText).toHaveBeenCalledTimes(1)
    const payload = writeText.mock.calls[0][0] as string

    expect(payload).toContain(CONTRACT_ID)
    expect(payload).toContain(NETWORK)
    expect(payload).toContain('500')
    expect(payload).not.toContain('{{')
    expect(payload).not.toContain('}}')
  })

  it('copied snippet contains no secret material', () => {
    render(
      <ContractExpiryBanner
        liveUntilLedgerSeq={1500}
        currentLedger={1000}
        contractId={CONTRACT_ID}
        network={NETWORK}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /copy renewal snippet/i }))

    const payload = writeText.mock.calls[0][0] as string
    expect(payload).not.toMatch(/secret/i)
    expect(payload).not.toMatch(/private\s*key/i)
    expect(payload).not.toMatch(/seed/i)
    expect(payload).not.toMatch(/S[A-Z2-7]{55}/)
  })

  it('renders no actions when expiry data is missing', () => {
    const { container } = render(
      <ContractExpiryBanner
        liveUntilLedgerSeq={null}
        currentLedger={1000}
        contractId={CONTRACT_ID}
        network={NETWORK}
      />
    )
    expect(container).toBeEmptyDOMElement()
    expect(screen.queryByRole('button', { name: /copy renewal snippet/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /view contract/i })).toBeNull()
  })
})
