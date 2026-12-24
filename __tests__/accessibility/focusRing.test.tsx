// @vitest-environment jsdom
/**
 * Focus-visible ring audit (#755): sampled interactive controls must carry the
 * shared FOCUS_RING classes, and the ring token must be defined in tailwind.
 */
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { FOCUS_RING, HIT_AREA } from '@/lib/a11y'
import CopyButton from '@/components/CopyButton'
import SortToggle from '@/components/SortToggle'
import Button from '@/components/ui/Button'
import { ToastProvider, useToast } from '@/components/ToastProvider'
import WebhookLog from '@/components/WebhookLog'
import { AlertPayload } from '@/types'

const RING_CLASSES = ['focus-visible:ring-2', 'focus-visible:ring-focus', 'focus-visible:ring-offset-2']

function expectRing(el: HTMLElement) {
  for (const cls of RING_CLASSES) expect(el).toHaveClass(cls)
  expect(el).toHaveClass('focus:outline-none')
}

describe('focus ring token', () => {
  it('FOCUS_RING contains the ring classes', () => {
    for (const cls of RING_CLASSES) expect(FOCUS_RING.split(' ')).toContain(cls)
  })

  it('is defined as a colour in tailwind.config.ts and lib/ is scanned for classes', () => {
    const config = readFileSync(join(process.cwd(), 'tailwind.config.ts'), 'utf8')
    expect(config).toMatch(/focus:\s*"#[0-9a-fA-F]{6}"/)
    expect(config).toContain('./lib/**/*')
  })
})

describe('sampled controls expose the focus-visible ring', () => {
  it('CopyButton', () => {
    render(<CopyButton text="abc" />)
    const button = screen.getByRole('button', { name: 'Copy to clipboard' })
    expectRing(button)
    expect(button).toHaveClass(HIT_AREA)
  })

  it('SortToggle', () => {
    render(<SortToggle direction="desc" onToggle={vi.fn()} />)
    expectRing(screen.getByRole('button'))
  })

  it('Button', () => {
    render(<Button>Go</Button>)
    const button = screen.getByRole('button', { name: 'Go' })
    expect(button).toHaveClass('focus-visible:ring-2')
    expect(button).toHaveClass('focus:outline-none')
  })

  it('toast dismiss controls', () => {
    function Fire() {
      const { addToast } = useToast()
      return <button onClick={() => { addToast('a', 'info', 0); addToast('b', 'info', 0) }}>Fire</button>
    }
    render(
      <ToastProvider>
        <Fire />
      </ToastProvider>
    )
    act(() => {
      screen.getByText('Fire').click()
    })
    screen.getAllByLabelText('Dismiss notification').forEach(expectRing)
    expectRing(screen.getByText('Dismiss all'))
  })

  it('WebhookLog filter and export controls', () => {
    URL.createObjectURL = vi.fn()
    const alert: AlertPayload = {
      label: 'c',
      contract_id: 'C1',
      network: 'testnet',
      rule_triggered: 'LargeTransfer',
      transaction_hash: 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
      timestamp: Date.now(),
      horizon_link: 'https://horizon-testnet.stellar.org/transactions/abc',
    }
    render(<WebhookLog alerts={[alert]} network="testnet" />)
    expectRing(screen.getByRole('button', { name: 'All Rules' }))
    expectRing(screen.getByRole('button', { name: 'LargeTransfer' }))
    expectRing(screen.getByRole('button', { name: 'Export CSV' }))
  })
})
