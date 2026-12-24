// @vitest-environment jsdom
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import ContractListToolbar from '@/components/ContractListToolbar'

const baseProps = {
  search: '',
  onSearchChange: vi.fn(),
  networkFilters: [] as any[],
  onNetworkFilterToggle: vi.fn(),
  networkCounts: { all: 2, mainnet: 1, testnet: 1, futurenet: 0 } as any,
  sortBy: 'newest' as const,
  onSortChange: vi.fn(),
  viewMode: 'flat' as const,
  onViewModeChange: vi.fn(),
  displayMode: 'list' as any,
  onDisplayModeChange: vi.fn(),
  hasAnyContracts: true,
  resultCount: 2,
  allVisibleSelected: false,
  onToggleSelectAll: vi.fn(),
}

describe('Contract list density toggle (#810)', () => {
  it('renders a pressed-state density group and toggles preference', () => {
    const onDensityChange = vi.fn()
    render(
      <ContractListToolbar
        {...baseProps}
        density="comfortable"
        onDensityChange={onDensityChange}
      />
    )

    const group = screen.getByRole('group', { name: /table density/i })
    expect(group).toBeInTheDocument()

    const comfortable = screen.getByRole('button', { name: 'Comfortable' })
    const compact = screen.getByRole('button', { name: 'Compact' })
    expect(comfortable).toHaveAttribute('aria-pressed', 'true')
    expect(compact).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(compact)
    expect(onDensityChange).toHaveBeenCalledWith('compact')
  })

  it('marks compact as pressed when compact density is active', () => {
    render(
      <ContractListToolbar
        {...baseProps}
        density="compact"
        onDensityChange={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: 'Compact' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Comfortable' })).toHaveAttribute('aria-pressed', 'false')
  })
})
