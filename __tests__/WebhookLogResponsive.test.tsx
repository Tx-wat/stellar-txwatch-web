import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { WebhookLogCard } from '@/components/WebhookLogCard'
import type { AlertPayload } from '@/types'

const alert: AlertPayload = {
  id: 'a1',
  contract_id: 'C1',
  network: 'testnet',
  rule_triggered: 'LargeTransfer',
  rule_name: 'Big moves',
  transaction_hash: 'abcdef1234567890abcdef1234567890',
  timestamp: Date.now(),
  function_name: 'transfer',
  amount: 42,
  delivery_status: 'failed',
  delivery_ms: 1500,
}

describe('WebhookLogCard (responsive card layout)', () => {
  it('renders all key fields and actions', () => {
    render(<WebhookLogCard alert={alert} network="testnet" formattedTime="2026-01-01 00:00:00" formattedLatency="1.50 s" onViewPayload={() => {}} />)
    expect(screen.getByText('Time')).toBeInTheDocument()
    expect(screen.getByText('Rule')).toBeInTheDocument()
    expect(screen.getByText('Function')).toBeInTheDocument()
    expect(screen.getByText('Amount')).toBeInTheDocument()
    expect(screen.getByText('Latency')).toBeInTheDocument()
    expect(screen.getByText('Tx Hash')).toBeInTheDocument()
    expect(screen.getByText('transfer')).toBeInTheDocument()
    expect(screen.getByText('42 XLM')).toBeInTheDocument()
    expect(screen.getByText('1.50 s')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /view payload/i })).toBeInTheDocument()
    expect(screen.getByRole('link')).toHaveAttribute('href', expect.stringContaining('abcdef'))
  })
})
