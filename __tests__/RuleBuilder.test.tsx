// @vitest-environment jsdom
/**
 * RuleBuilder.test.tsx
 *
 * Component tests covering every rule type, validation errors,
 * duplicate detection, and the edit / cancel / remove flows.
 */
import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import React, { useState } from 'react'
import RuleBuilder from '@/components/RuleBuilder'
import { AlertRule, AlertRuleType } from '@/types'

vi.mock('@/lib/api', () => ({
  fetchContractFunctions: vi.fn(),
}))
import { fetchContractFunctions } from '@/lib/api'

/** Stateful harness so the controlled `rules` prop stays in sync. */
function Harness({ initial = [], onChange, contractId }: { initial?: AlertRule[]; onChange?: (r: AlertRule[]) => void; contractId?: string }) {
  const [rules, setRules] = useState<AlertRule[]>(initial)
  return (
    <RuleBuilder
      rules={rules}
      contractId={contractId}
      onChange={(r) => {
        setRules(r)
        onChange?.(r)
      }}
    />
  )
}

function selectType(type: AlertRuleType) {
  fireEvent.change(screen.getByRole('combobox', { name: 'Rule type' }), {
    target: { value: type },
  })
}

describe('RuleBuilder function autocomplete (issue #626)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows a loading indicator while the contract spec is being fetched', async () => {
    let resolveFn: (v: string[]) => void = () => {}
    (fetchContractFunctions as ReturnType<typeof vi.fn>).mockImplementation(
      () => new Promise((resolve) => { resolveFn = resolve })
    )
    render(<Harness contractId="CABC123" />)
    selectType('FunctionCalled')
    expect(screen.getByText(/Loading contract functions/)).toBeInTheDocument()
    resolveFn(['transfer', 'mint'])
  })

  it('shares the fetched function list between FunctionCalled and AdminFunctionCalled', async () => {
    (fetchContractFunctions as ReturnType<typeof vi.fn>).mockResolvedValue(['transfer', 'mint'])
    render(<Harness contractId="CABC123" />)
    selectType('FunctionCalled')
    const input = await screen.findByPlaceholderText('e.g. transfer')
    expect(input).toHaveAttribute('list', 'rule-builder-function-names')

    selectType('AdminFunctionCalled')
    const adminInput = screen.getByPlaceholderText('e.g. set_admin, upgrade, migrate')
    expect(adminInput).toHaveAttribute('list', 'rule-builder-function-names')
    expect(fetchContractFunctions).toHaveBeenCalledTimes(1)
  })

  it('does not fetch or show a datalist when no contractId is provided', () => {
    render(<Harness />)
    selectType('FunctionCalled')
    const input = screen.getByPlaceholderText('e.g. transfer')
    expect(input).not.toHaveAttribute('list')
    expect(fetchContractFunctions).not.toHaveBeenCalled()
  })
})

describe('RuleBuilder', () => {
  // ── Defaults ────────────────────────────────────────────────────────────────

  it('renders the rule type dropdown with AnyTransaction as default', () => {
    render(<Harness />)
    const select = screen.getByRole('combobox', { name: 'Rule type' }) as HTMLSelectElement
    expect(select).toHaveValue('AnyTransaction')
    expect(screen.getByText('Alert on every transaction')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /add rule/i })).toBeInTheDocument()
  })

  it('adds an AnyTransaction rule to the list', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Any Transaction')).toBeInTheDocument()
  })

  // ── LargeTransfer ───────────────────────────────────────────────────────────

  it('shows the threshold input for LargeTransfer and errors on empty threshold', () => {
    render(<Harness />)
    selectType('LargeTransfer')
    expect(screen.getByPlaceholderText('e.g. 10000')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Enter a valid XLM threshold')).toBeInTheDocument()
  })

  it('rejects a non-positive LargeTransfer threshold', () => {
    render(<Harness />)
    selectType('LargeTransfer')
    fireEvent.change(screen.getByPlaceholderText('e.g. 10000'), { target: { value: '-5' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Threshold must be greater than 0')).toBeInTheDocument()
  })

  it('adds a valid LargeTransfer rule', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('LargeTransfer')
    fireEvent.change(screen.getByPlaceholderText('e.g. 10000'), { target: { value: '1000' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([{ type: 'LargeTransfer', threshold_xlm: 1000 }])
    expect(screen.getByText('>= 1000 XLM')).toBeInTheDocument()
  })

  it('lists HighFee as a rule type', () => {
    render(<Harness />)
    expect(screen.getByRole('option', { name: /HighFee/ })).toBeInTheDocument()
  })

  it('shows the stroops input for HighFee and errors on empty threshold', () => {
    render(<Harness />)
    selectType('HighFee')
    expect(screen.getByPlaceholderText('e.g. 100000')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Enter a valid stroops threshold')).toBeInTheDocument()
  })

  it('rejects a non-positive or fractional HighFee threshold', () => {
    render(<Harness />)
    selectType('HighFee')
    const input = screen.getByPlaceholderText('e.g. 100000')
    fireEvent.change(input, { target: { value: '-5' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Stroops threshold must be a whole number greater than 0')).toBeInTheDocument()
  })

  it('adds a valid HighFee rule', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('HighFee')
    fireEvent.change(screen.getByPlaceholderText('e.g. 100000'), { target: { value: '100000' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([{ type: 'HighFee', threshold_stroops: 100000 }])
    expect(screen.getByText('> 100000 stroops')).toBeInTheDocument()
  })
  // ── FunctionCalled ──────────────────────────────────────────────────────────

  it('shows the function name input for FunctionCalled and errors when empty', () => {
    render(<Harness />)
    selectType('FunctionCalled')
    expect(screen.getByPlaceholderText('e.g. transfer')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Enter a function name')).toBeInTheDocument()
  })

  it('rejects an invalid FunctionCalled name', () => {
    render(<Harness />)
    selectType('FunctionCalled')
    fireEvent.change(screen.getByPlaceholderText('e.g. transfer'), {
      target: { value: '1bad-name' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(
      screen.getByText(/function name must start with a letter or underscore/i)
    ).toBeInTheDocument()
  })

  it('adds a valid FunctionCalled rule', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('FunctionCalled')
    fireEvent.change(screen.getByPlaceholderText('e.g. transfer'), {
      target: { value: 'transfer' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([{ type: 'FunctionCalled', function_name: 'transfer' }])
  })

  // ── AdminFunctionCalled ─────────────────────────────────────────────────────

  it('parses comma-separated AdminFunctionCalled names and sorts them', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('AdminFunctionCalled')
    expect(screen.getByText('(comma separated)')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('e.g. set_admin, upgrade, migrate'), {
      target: { value: 'upgrade, set_admin' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      { type: 'AdminFunctionCalled', function_names: ['set_admin', 'upgrade'] },
    ])
  })

  it('errors when AdminFunctionCalled has no names', () => {
    render(<Harness />)
    selectType('AdminFunctionCalled')
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Enter at least one function name')).toBeInTheDocument()
  })

  // ── SorobanInvocation ───────────────────────────────────────────────────────

  it('shows the SorobanInvocation option in the dropdown', () => {
    render(<Harness />)
    const select = screen.getByRole('combobox')
    expect(select).toContainHTML('SorobanInvocation')
  })

  it('adds a SorobanInvocation rule with no extra inputs required', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('SorobanInvocation')
    expect(
      screen.getByText('Alert on any Soroban contract invocation')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([{ type: 'SorobanInvocation' }])
    expect(screen.getByText('Soroban Invoke')).toBeInTheDocument()
  })

  it('warns on duplicate SorobanInvocation rules', () => {
    const onChange = vi.fn()
    render(<Harness initial={[{ type: 'SorobanInvocation' }]} onChange={onChange} />)
    selectType('SorobanInvocation')
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('This rule already exists')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  // ── InsufficientFunds ───────────────────────────────────────────────────────

  it('shows the InsufficientFunds option in the dropdown', () => {
    render(<Harness />)
    const select = screen.getByRole('combobox')
    expect(select).toContainHTML('InsufficientFunds')
  })

  it('adds an InsufficientFunds rule with no extra inputs required', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('InsufficientFunds')
    expect(
      screen.getByText('Alert when a transaction fails due to insufficient funds')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([{ type: 'InsufficientFunds' }])
    expect(screen.getByText('Insufficient Funds')).toBeInTheDocument()
  })

  it('warns on duplicate InsufficientFunds rules', () => {
    const onChange = vi.fn()
    render(<Harness initial={[{ type: 'InsufficientFunds' }]} onChange={onChange} />)
    selectType('InsufficientFunds')
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('This rule already exists')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  // ── SourceAccountMatch ──────────────────────────────────────────────────────

  it('shows the source account input for SourceAccountMatch', () => {
    render(<Harness />)
    selectType('SourceAccountMatch')
    expect(screen.getByPlaceholderText('e.g. GABC...XYZ')).toBeInTheDocument()
    expect(
      screen.getByText('Alert when a transaction originates from a specific source account')
    ).toBeInTheDocument()
  })

  it('errors when SourceAccountMatch has no address', () => {
    render(<Harness />)
    selectType('SourceAccountMatch')
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Enter a source account address')).toBeInTheDocument()
  })

  it('rejects an invalid G-address for SourceAccountMatch', () => {
    render(<Harness />)
    selectType('SourceAccountMatch')
    fireEvent.change(screen.getByPlaceholderText('e.g. GABC...XYZ'), {
      target: { value: 'NOTAVALIDADDRESS' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(
      screen.getByText('Enter a valid Stellar G-address (starts with G, 56 characters)')
    ).toBeInTheDocument()
  })

  it('adds a valid SourceAccountMatch rule', () => {
    const onChange = vi.fn()
    // 56-char G-address (G + 55 A's)
    const validAddress = 'G' + 'A'.repeat(55)
    render(<Harness onChange={onChange} />)
    selectType('SourceAccountMatch')
    fireEvent.change(screen.getByPlaceholderText('e.g. GABC...XYZ'), {
      target: { value: validAddress },
    })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      { type: 'SourceAccountMatch', source_account: validAddress },
    ])
    expect(screen.getByText('Source Account')).toBeInTheDocument()
  })

  it('warns on duplicate SourceAccountMatch rules', () => {
    const validAddress = 'G' + 'A'.repeat(55)
    const onChange = vi.fn()
    render(
      <Harness
        initial={[{ type: 'SourceAccountMatch', source_account: validAddress }]}
        onChange={onChange}
      />
    )
    selectType('SourceAccountMatch')
    fireEvent.change(screen.getByPlaceholderText('e.g. GABC...XYZ'), {
      target: { value: validAddress },
    })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('This rule already exists')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  // ── TimeWindow ──────────────────────────────────────────────────────────────

  it('shows hours_utc, weekdays, and wrap_rule inputs for TimeWindow', () => {
    render(<Harness />)
    selectType('TimeWindow')
    expect(screen.getByPlaceholderText('e.g. 9, 10, 11, 14')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('e.g. 0, 1, 2, 3, 4')).toBeInTheDocument()
    // wrap_rule selector — there is exactly one combobox for rule type, plus the wrap_rule one
    const selects = screen.getAllByRole('combobox')
    expect(selects.length).toBeGreaterThanOrEqual(2)
  })

  it('errors when TimeWindow has neither hours nor weekdays', () => {
    render(<Harness />)
    selectType('TimeWindow')
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Enter at least one UTC hour or weekday')).toBeInTheDocument()
  })

  it('adds a valid TimeWindow rule with hours_utc only', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('TimeWindow')
    fireEvent.change(screen.getByPlaceholderText('e.g. 9, 10, 11, 14'), {
      target: { value: '9, 10, 11' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      { type: 'TimeWindow', hours_utc: [9, 10, 11] },
    ])
    expect(screen.getByText('Time Window')).toBeInTheDocument()
  })

  it('adds a valid TimeWindow rule with weekdays only', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('TimeWindow')
    fireEvent.change(screen.getByPlaceholderText('e.g. 0, 1, 2, 3, 4'), {
      target: { value: '0, 1, 2, 3, 4' },
    })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      { type: 'TimeWindow', weekdays: [0, 1, 2, 3, 4] },
    ])
  })

  it('adds a TimeWindow rule with hours_utc, weekdays, and wrap_rule', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('TimeWindow')
    fireEvent.change(screen.getByPlaceholderText('e.g. 9, 10, 11, 14'), {
      target: { value: '9' },
    })
    fireEvent.change(screen.getByPlaceholderText('e.g. 0, 1, 2, 3, 4'), {
      target: { value: '0, 4' },
    })
    // Select the wrap_rule — it is the second combobox
    const selects = screen.getAllByRole('combobox')
    const wrapSelect = selects[selects.length - 1]
    fireEvent.change(wrapSelect, { target: { value: 'LargeTransfer' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      {
        type: 'TimeWindow',
        hours_utc: [9],
        weekdays: [0, 4],
        wrap_rule: 'LargeTransfer',
      },
    ])
  })

  it('shows a summary for TimeWindow with hours and wrap_rule', () => {
    render(
      <Harness
        initial={[
          { type: 'TimeWindow', hours_utc: [9, 10], wrap_rule: 'LargeTransfer' },
        ]}
      />
    )
    expect(screen.getByText(/hours: 9,10/)).toBeInTheDocument()
    expect(screen.getByText(/wraps: LargeTransfer/)).toBeInTheDocument()
  })

  // ── LedgerSequenceRange (issue #731) ───────────────────────────────────────

  it('shows the from/to ledger inputs for LedgerSequenceRange', () => {
    render(<Harness />)
    selectType('LedgerSequenceRange')
    expect(screen.getByPlaceholderText('e.g. 1000000')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('e.g. 1000100')).toBeInTheDocument()
  })

  it('errors when LedgerSequenceRange is missing from/to', () => {
    render(<Harness />)
    selectType('LedgerSequenceRange')
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Enter a valid "from" ledger sequence')).toBeInTheDocument()
  })

  it('errors when LedgerSequenceRange "from" is greater than "to"', () => {
    render(<Harness />)
    selectType('LedgerSequenceRange')
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000000'), { target: { value: '200' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000100'), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(
      screen.getByText('"From" ledger must be less than or equal to "to" ledger')
    ).toBeInTheDocument()
  })

  it('errors when a LedgerSequenceRange bound is negative', () => {
    render(<Harness />)
    selectType('LedgerSequenceRange')
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000000'), { target: { value: '-5' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000100'), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Ledger sequence numbers must be 0 or greater')).toBeInTheDocument()
  })

  it('adds a valid LedgerSequenceRange rule at the boundary where from equals to', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('LedgerSequenceRange')
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000000'), { target: { value: '500' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000100'), { target: { value: '500' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      { type: 'LedgerSequenceRange', ledger_from: 500, ledger_to: 500 },
    ])
    expect(screen.getByText('Ledger 500–500')).toBeInTheDocument()
  })

  it('adds a valid LedgerSequenceRange rule and shows the range summary', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('LedgerSequenceRange')
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000000'), { target: { value: '1000000' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000100'), { target: { value: '1000100' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      { type: 'LedgerSequenceRange', ledger_from: 1000000, ledger_to: 1000100 },
    ])
    expect(screen.getByText('Ledger 1000000–1000100')).toBeInTheDocument()
    expect(screen.getByText('Ledger Range')).toBeInTheDocument()
  })

  it('warns on duplicate LedgerSequenceRange rules', () => {
    const onChange = vi.fn()
    render(
      <Harness
        initial={[{ type: 'LedgerSequenceRange', ledger_from: 10, ledger_to: 20 }]}
        onChange={onChange}
      />
    )
    selectType('LedgerSequenceRange')
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000000'), { target: { value: '10' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. 1000100'), { target: { value: '20' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('This rule already exists')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  // ── FunctionCallCount (issue #729) ──────────────────────────────────────────

  it('lists FunctionCallCount and shows the function name and count inputs', () => {
    render(<Harness />)
    expect(screen.getByRole('option', { name: /FunctionCallCount/ })).toBeInTheDocument()
    selectType('FunctionCallCount')
    expect(screen.getByPlaceholderText('e.g. mint')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('e.g. 3')).toBeInTheDocument()
    expect(screen.getByText(/per transaction, not per poll cycle/)).toBeInTheDocument()
  })

  it('errors when FunctionCallCount has a blank function name', () => {
    render(<Harness />)
    selectType('FunctionCallCount')
    fireEvent.change(screen.getByPlaceholderText('e.g. 3'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Enter a function name')).toBeInTheDocument()
  })

  it('rejects an invalid FunctionCallCount function name', () => {
    render(<Harness />)
    selectType('FunctionCallCount')
    fireEvent.change(screen.getByPlaceholderText('e.g. mint'), { target: { value: '1bad-name' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. 3'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(
      screen.getByText(/function name must start with a letter or underscore/i)
    ).toBeInTheDocument()
  })

  it('errors when FunctionCallCount has no call count and rejects a count below 1', () => {
    render(<Harness />)
    selectType('FunctionCallCount')
    fireEvent.change(screen.getByPlaceholderText('e.g. mint'), { target: { value: 'mint' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Enter a valid call count')).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('e.g. 3'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('Minimum call count must be at least 1')).toBeInTheDocument()
  })

  it('adds a valid FunctionCallCount rule and shows its summary and badge', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    selectType('FunctionCallCount')
    fireEvent.change(screen.getByPlaceholderText('e.g. mint'), { target: { value: 'mint' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. 3'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      { type: 'FunctionCallCount', function_name: 'mint', min_count: 3 },
    ])
    expect(screen.getByText('mint >= 3 calls')).toBeInTheDocument()
    expect(screen.getByText('Function Calls')).toBeInTheDocument()
  })

  it('populates the FunctionCallCount draft when editing and replaces it on update', () => {
    const onChange = vi.fn()
    render(
      <Harness
        initial={[{ type: 'FunctionCallCount', function_name: 'mint', min_count: 3 }]}
        onChange={onChange}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /edit rule/i }))
    expect(screen.getByRole('combobox', { name: 'Rule type' })).toHaveValue('FunctionCallCount')
    expect(screen.getByPlaceholderText('e.g. mint')).toHaveValue('mint')
    expect(screen.getByPlaceholderText('e.g. 3')).toHaveValue(3)
    fireEvent.change(screen.getByPlaceholderText('e.g. mint'), { target: { value: 'burn' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. 3'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: /update rule/i }))
    expect(onChange).toHaveBeenCalledWith([
      { type: 'FunctionCallCount', function_name: 'burn', min_count: 5 },
    ])
    expect(screen.getByText('burn >= 5 calls')).toBeInTheDocument()
    expect(screen.queryByText('mint >= 3 calls')).not.toBeInTheDocument()
  })

  it('warns on duplicate FunctionCallCount rules but allows the same function with a different count', () => {
    const onChange = vi.fn()
    render(
      <Harness
        initial={[{ type: 'FunctionCallCount', function_name: 'mint', min_count: 3 }]}
        onChange={onChange}
      />
    )
    selectType('FunctionCallCount')
    fireEvent.change(screen.getByPlaceholderText('e.g. mint'), { target: { value: 'mint' } })
    fireEvent.change(screen.getByPlaceholderText('e.g. 3'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('This rule already exists')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('e.g. 3'), { target: { value: '4' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenLastCalledWith([
      { type: 'FunctionCallCount', function_name: 'mint', min_count: 3 },
      { type: 'FunctionCallCount', function_name: 'mint', min_count: 4 },
    ])
  })

  // ── Shared flows ────────────────────────────────────────────────────────────

  it('warns on duplicate rules and does not add them', () => {
    const onChange = vi.fn()
    render(<Harness initial={[{ type: 'AnyTransaction' }]} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(screen.getByText('This rule already exists')).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getAllByText('Any Transaction')).toHaveLength(1)
  })

  it('populates the draft when editing and replaces the rule on update', () => {
    const onChange = vi.fn()
    render(
      <Harness initial={[{ type: 'LargeTransfer', threshold_xlm: 500 }]} onChange={onChange} />
    )
    fireEvent.click(screen.getByRole('button', { name: /edit rule/i }))

    expect(screen.getByRole('combobox')).toHaveValue('LargeTransfer')
    expect(screen.getByPlaceholderText('e.g. 10000')).toHaveValue(500)
    expect(screen.getByRole('button', { name: /update rule/i })).toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText('e.g. 10000'), { target: { value: '2500' } })
    fireEvent.click(screen.getByRole('button', { name: /update rule/i }))

    expect(onChange).toHaveBeenCalledWith([{ type: 'LargeTransfer', threshold_xlm: 2500 }])
    expect(screen.getByText('>= 2500 XLM')).toBeInTheDocument()
    expect(screen.queryByText('>= 500 XLM')).not.toBeInTheDocument()
  })

  it('reverts the draft when cancel is clicked', () => {
    render(<Harness initial={[{ type: 'FunctionCalled', function_name: 'burn' }]} />)
    fireEvent.click(screen.getByRole('button', { name: /edit rule/i }))
    expect(screen.getByPlaceholderText('e.g. transfer')).toHaveValue('burn')

    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }))
    expect(screen.queryByRole('button', { name: /update rule/i })).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Rule type' })).toHaveValue('AnyTransaction')

    expect(screen.getByText('burn')).toBeInTheDocument()
  })

  it('removes a rule from the list', () => {
    const onChange = vi.fn()
    render(
      <Harness
        initial={[{ type: 'AnyTransaction' }, { type: 'TransactionFailed' }]}
        onChange={onChange}
      />
    )
    const removeButtons = screen.getAllByRole('button', { name: /remove rule/i })
    fireEvent.click(removeButtons[0])
    expect(onChange).toHaveBeenCalledWith([{ type: 'TransactionFailed' }])
    expect(screen.queryByText('Any Transaction')).not.toBeInTheDocument()
    expect(screen.getByText('Tx Failed')).toBeInTheDocument()
  })

  it('shows the rule count badge without a warning under the limit', () => {
    render(<Harness initial={[{ type: 'AnyTransaction' }]} />)
    expect(screen.getByTestId('rule-count-badge')).toHaveTextContent('1 rule')
    expect(screen.queryByTestId('rule-count-warning')).not.toBeInTheDocument()
  })

  it('shows a warning badge when rule count exceeds the threshold', () => {
    const manyRules: AlertRule[] = Array.from({ length: 21 }, () => ({ type: 'AnyTransaction' }))
    render(<Harness initial={manyRules} />)
    expect(screen.getByTestId('rule-count-badge')).toHaveTextContent('21 rules')
    expect(screen.getByTestId('rule-count-warning')).toBeInTheDocument()
  })

  // ── Unsupported rule type preservation (issue #732) ────────────────────────

  it('renders an unknown rule type as preserved-as-is instead of dropping or rewriting it', () => {
    const unsupported = { type: 'SuccessRateThreshold', window_txs: 100, min_success_ratio: 0.95 } as unknown as AlertRule
    render(<Harness initial={[unsupported]} />)
    expect(screen.getByText('Unsupported rule type — preserved as-is')).toBeInTheDocument()
    expect(screen.getByText(JSON.stringify(unsupported))).toBeInTheDocument()
    // No editor affordance for a type the builder doesn't know how to render.
    expect(screen.queryByRole('button', { name: /edit rule/i })).not.toBeInTheDocument()
  })

  it('round-trips an unsupported rule byte-equal while adding and removing other rules', () => {
    // FunctionCallCount is supported since #729; use a still-unsupported core
    // rule type (SuccessRateThreshold) as the preserved-as-is example instead.
    const unsupported = { type: 'SuccessRateThreshold', window_txs: 100, min_success_ratio: 0.95 } as unknown as AlertRule
    const onChange = vi.fn()
    render(
      <Harness
        initial={[unsupported, { type: 'AnyTransaction' }]}
        onChange={onChange}
      />
    )

    // Adding a new, supported rule must not touch the unsupported entry.
    selectType('HighFee')
    fireEvent.change(screen.getByPlaceholderText('e.g. 100000'), { target: { value: '100000' } })
    fireEvent.click(screen.getByRole('button', { name: /add rule/i }))
    expect(onChange).toHaveBeenLastCalledWith([
      unsupported,
      { type: 'AnyTransaction' },
      { type: 'HighFee', threshold_stroops: 100000 },
    ])

    // Removing the other supported rule must leave the unsupported entry
    // byte-equal, not reconstructed or coerced.
    const removeButtons = screen.getAllByRole('button', { name: /remove rule/i })
    fireEvent.click(removeButtons[1])
    expect(onChange).toHaveBeenLastCalledWith([unsupported, { type: 'HighFee', threshold_stroops: 100000 }])
    expect(onChange.mock.calls.at(-1)?.[0][0]).toBe(unsupported)
  })
})
