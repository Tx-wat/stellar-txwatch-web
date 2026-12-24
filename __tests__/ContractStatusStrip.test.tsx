// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ContractStatusStrip from '@/components/ContractStatusStrip'
import type { WatchedContract } from '@/types'

function contract(id: string, overrides: Partial<WatchedContract> = {}): WatchedContract {
  return {
    id,
    label: id,
    contract_id: 'C' + id,
    network: 'testnet',
    rules: [],
    webhook_url: 'https://example.com/hook',
    created_at: 0,
    updated_at: 0,
    instanceLiveUntilLedgerSeq: 100,
    enabled: true,
    ...overrides,
  } as WatchedContract
}

describe('ContractStatusStrip', () => {
  it('shows counts for each bucket', () => {
    render(
      <ContractStatusStrip
        contracts={[
          contract('a', { instanceLiveUntilLedgerSeq: undefined }),
          contract('b', { enabled: false }),
          contract('c', { webhook_url: '' }),
        ]}
      />
    )
    expect(screen.getByText('Unverified').nextSibling).toHaveTextContent('1')
    expect(screen.getByText('Paused').nextSibling).toHaveTextContent('1')
    expect(screen.getByText('No webhook').nextSibling).toHaveTextContent('1')
  })

  it('links each tile to the matching filtered list view', () => {
    render(<ContractStatusStrip contracts={[contract('a', { enabled: false })]} />)
    expect(screen.getByRole('link', { name: /Paused/ })).toHaveAttribute('href', '/contracts?filter=paused')
    expect(screen.getByRole('link', { name: /Unverified/ })).toHaveAttribute('href', '/contracts?filter=unverified')
    expect(screen.getByRole('link', { name: /No webhook/ })).toHaveAttribute('href', '/contracts?filter=no-webhook')
  })

  it('renders a stable empty state when all counts are zero', () => {
    const { rerender } = render(<ContractStatusStrip contracts={[contract('a')]} />)
    const first = screen.getByTestId('contract-status-strip').textContent
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    rerender(<ContractStatusStrip contracts={[contract('a')]} />)
    expect(screen.getByTestId('contract-status-strip').textContent).toBe(first)
  })
})
