// @vitest-environment jsdom
import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import AlertsLoading from '@/app/alerts/loading'
import CompareContractsLoading from '@/app/contracts/compare/loading'

describe('Route loading skeletons (#809)', () => {
  it('renders alerts loading skeleton with accessible status and layout sections', () => {
    const { container } = render(<AlertsLoading />)

    const status = screen.getByRole('status', { name: /loading alerts/i })
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(screen.getByText(/loading alerts…/i)).toBeInTheDocument()

    // Header + filter card + 5 feed rows (theme tokens, layout geometry)
    const cards = container.querySelectorAll('.bg-zinc-900.border.border-zinc-800.rounded-xl')
    expect(cards.length).toBe(6) // filters card + 5 alert rows
    expect(container.querySelectorAll('.grid.grid-cols-2').length).toBeGreaterThanOrEqual(1)
    expect(container.querySelectorAll('.animate-pulse').length).toBe(1)
  })

  it('renders compare loading skeleton with split panes and shared timeline area', () => {
    const { container } = render(<CompareContractsLoading />)

    const status = screen.getByRole('status', { name: /loading contract comparison/i })
    expect(status).toHaveAttribute('aria-busy', 'true')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(screen.getByText(/loading contract comparison…/i)).toBeInTheDocument()

    // Two selector cards and two compare panes
    const panes = container.querySelectorAll('[data-testid="compare-skeleton-columns"] > div')
    expect(panes.length).toBe(2)

    // Shared timeline summary + rule diff + count chart + 2 selectors + 2 panes = themed surfaces
    expect(container.querySelectorAll('.bg-zinc-900.border.border-zinc-800').length).toBeGreaterThanOrEqual(6)

    // Uses WebhookLogSkeleton composition (table header grid present)
    expect(container.querySelectorAll('.grid.gap-4.border-b.border-zinc-800').length).toBe(2)
  })
})
