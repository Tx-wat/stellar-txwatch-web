import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import React, { useMemo, useRef } from 'react'
import type { AlertPayload } from '@/types'
import { selectAlertCountsByRuleType } from '@/lib/alertSelectors'

const alertsA: AlertPayload[] = [
  { id: '1', transaction_hash: 'tx1', contract_id: 'C1', rule_triggered: 'AnyTransaction', network: 'testnet', timestamp: 1000 },
  { id: '2', transaction_hash: 'tx2', contract_id: 'C1', rule_triggered: 'LargeTransfer', network: 'testnet', timestamp: 2000 },
]

function Probe({ alerts }: { alerts: AlertPayload[] }) {
  const renders = useRef(0)
  renders.current += 1
  // useMemo depends on alerts identity; selector itself is identity-memoized.
  const counts = useMemo(() => selectAlertCountsByRuleType(alerts), [alerts])
  const computeRef = useRef<{ last: unknown; count: number }>({ last: null, count: 0 })
  if (computeRef.current.last !== counts) {
    computeRef.current.last = counts
    computeRef.current.count += 1
  }
  return (
    <div>
      <span data-testid="renders">{renders.current}</span>
      <span data-testid="computes">{computeRef.current.count}</span>
      <span data-testid="total">{Object.values(counts).reduce((a, b) => a + b, 0)}</span>
    </div>
  )
}

describe('selector render-count guard', () => {
  it('recomputes aggregates only when data identity changes', () => {
    const { rerender } = render(<Probe alerts={alertsA} />)
    expect(screen.getByTestId('computes').textContent).toBe('1')
    expect(screen.getByTestId('total').textContent).toBe('2')

    // Rerender with same array identity: no recompute
    rerender(<Probe alerts={alertsA} />)
    expect(screen.getByTestId('computes').textContent).toBe('1')

    // Rerender with new array identity but same data: recomputes (identity-keyed memo)
    const alertsB = [...alertsA]
    rerender(<Probe alerts={alertsB} />)
    expect(screen.getByTestId('computes').textContent).toBe('2')
    expect(screen.getByTestId('total').textContent).toBe('2')

    // Rerender with actually changed data: recomputes
    const alertsC: AlertPayload[] = [...alertsA, { id: '3', transaction_hash: 'tx3', contract_id: 'C1', rule_triggered: 'HighFee', network: 'mainnet', timestamp: 3000 }]
    rerender(<Probe alerts={alertsC} />)
    expect(screen.getByTestId('computes').textContent).toBe('3')
    expect(screen.getByTestId('total').textContent).toBe('3')
  })
})
