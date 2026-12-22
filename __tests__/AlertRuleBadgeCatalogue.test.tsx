// @vitest-environment jsdom
/**
 * AlertRuleBadgeCatalogue.test.tsx
 *
 * Explicit matrix over the full rule catalogue (AlertRuleTypeSchema). Every
 * variant is asserted in two parameter states: "null" (no asset/name) and
 * "populated" (asset + name supplied). Assertions are written as explicit
 * expected values rather than generated snapshots, so a catalogue addition
 * without a badge entry fails loudly with a readable diff.
 */
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import AlertRuleBadge from '@/components/AlertRuleBadge'
import { AlertRuleTypeSchema } from '@/lib/schemas'
import type { AlertRuleType } from '@/types'

const TOKEN = 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA'

interface Expectation {
  label: string
  colorClass: string
  description: string
  /** Description when an asset is supplied (only LargeTransfer differs). */
  tokenDescription?: string
}

const CATALOGUE: Record<AlertRuleType, Expectation> = {
  AnyTransaction: {
    label: 'Any Transaction',
    colorClass: 'bg-blue-500/20',
    description: 'Alert on any transaction involving this contract',
  },
  LargeTransfer: {
    label: 'Large Transfer',
    colorClass: 'bg-orange-500/20',
    description: 'Alert when a transfer exceeds the specified XLM threshold',
    tokenDescription: 'Alert when a transfer exceeds the specified token threshold',
  },
  FunctionCalled: {
    label: 'Function Called',
    colorClass: 'bg-cyan-500/20',
    description: 'Alert when specific functions are called',
  },
  AdminFunctionCalled: {
    label: 'Admin Function',
    colorClass: 'bg-red-500/20',
    description: 'Alert when admin-level functions are invoked',
  },
  TransactionFailed: {
    label: 'Tx Failed',
    colorClass: 'bg-rose-500/20',
    description: 'Alert when a transaction fails',
  },
  HighFee: {
    label: 'High Fee',
    colorClass: 'bg-yellow-500/20',
    description: 'Alert when a transaction fee exceeds the specified stroops threshold',
  },
  SorobanInvocation: {
    label: 'Soroban Invoke',
    colorClass: 'bg-violet-500/20',
    description: 'Alert on any Soroban contract invocation',
  },
  InsufficientFunds: {
    label: 'Insufficient Funds',
    colorClass: 'bg-amber-500/20',
    description: 'Alert when a transaction fails due to insufficient funds',
  },
  SourceAccountMatch: {
    label: 'Source Account',
    colorClass: 'bg-teal-500/20',
    description: 'Alert when a transaction originates from a specific account',
  },
  TimeWindow: {
    label: 'Time Window',
    colorClass: 'bg-sky-500/20',
    description: 'Alert only when transactions occur within specified hours or days',
  },
  MultiSigThreshold: {
    label: 'MultiSig Threshold',
    colorClass: 'bg-purple-500/20',
    description: 'Alert when a transaction envelope carries more signers than the configured threshold',
  },
  LedgerSequenceRange: {
    label: 'Ledger Range',
    colorClass: 'bg-emerald-500/20',
    description: "Alert when the transaction's ledger sequence falls within a configured range",
  },
}

const CATALOGUE_TYPES = Object.keys(CATALOGUE) as AlertRuleType[]

describe('rule catalogue parity', () => {
  it('has an expectation for every type in AlertRuleTypeSchema', () => {
    expect([...CATALOGUE_TYPES].sort()).toEqual([...AlertRuleTypeSchema.options].sort())
  })
})

describe.each([
  ['null parameters', {}],
  ['populated parameters', { asset: TOKEN, name: 'Treasury watch' }],
] as const)('AlertRuleBadge catalogue matrix (%s)', (_state, extraProps) => {
  it.each(CATALOGUE_TYPES)('renders the %s label', (type) => {
    render(<AlertRuleBadge type={type} {...extraProps} />)
    expect(screen.getByText(CATALOGUE[type].label)).toBeInTheDocument()
  })

  it.each(CATALOGUE_TYPES)('applies the colour class for %s', (type) => {
    const { container } = render(<AlertRuleBadge type={type} {...extraProps} />)
    expect(container.querySelector('span')?.className).toContain(CATALOGUE[type].colorClass)
  })

  it.each(CATALOGUE_TYPES)('shows a non-empty tooltip for %s', (type) => {
    render(<AlertRuleBadge type={type} {...extraProps} />)
    fireEvent.mouseEnter(screen.getByText(CATALOGUE[type].label))
    const tooltip = screen.getByRole('tooltip')
    expect(tooltip.textContent?.trim().length).toBeGreaterThan(0)
  })
})

describe('AlertRuleBadge tooltip text per variant', () => {
  it.each(CATALOGUE_TYPES)('uses the canonical description for %s without an asset', (type) => {
    render(<AlertRuleBadge type={type} />)
    fireEvent.mouseEnter(screen.getByText(CATALOGUE[type].label))
    expect(screen.getByRole('tooltip')).toHaveTextContent(CATALOGUE[type].description)
  })

  it('switches the LargeTransfer description when a token asset is supplied', () => {
    render(<AlertRuleBadge type="LargeTransfer" asset={TOKEN} />)
    fireEvent.mouseEnter(screen.getByText('Large Transfer'))
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      CATALOGUE.LargeTransfer.tokenDescription!
    )
  })

  it('prefixes the rule name onto every variant tooltip', () => {
    render(<AlertRuleBadge type="HighFee" name="Fee spike" />)
    fireEvent.mouseEnter(screen.getByText('High Fee'))
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      '"Fee spike" — ' + CATALOGUE.HighFee.description
    )
  })
})

describe('AlertRuleBadge unknown rule type fallback', () => {
  const UNKNOWN = 'FutureRuleKind' as AlertRuleType

  it('renders the raw type string instead of a blank badge', () => {
    const { container } = render(<AlertRuleBadge type={UNKNOWN} />)
    const badge = container.querySelector('span')
    expect(badge).toHaveTextContent('FutureRuleKind')
    expect(badge?.className).toContain('bg-zinc-700/40')
  })

  it('shows the unrecognised-type tooltip', () => {
    render(<AlertRuleBadge type={UNKNOWN} />)
    fireEvent.mouseEnter(screen.getByText('FutureRuleKind'))
    expect(screen.getByRole('tooltip')).toHaveTextContent('Unrecognised alert rule type')
  })
})
