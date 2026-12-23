// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import LargeTransferEditor from '@/components/rules/LargeTransferEditor'
import HighFeeEditor from '@/components/rules/HighFeeEditor'
import FunctionCalledEditor from '@/components/rules/FunctionCalledEditor'
import AdminFunctionCalledEditor from '@/components/rules/AdminFunctionCalledEditor'
import SourceAccountMatchEditor from '@/components/rules/SourceAccountMatchEditor'
import TimeWindowEditor from '@/components/rules/TimeWindowEditor'
import FunctionCallCountEditor from '@/components/rules/FunctionCallCountEditor'
import { RULE_EDITOR_REGISTRY } from '@/components/rules/registry'

const baseCtx = {
  exportedFunctions: null,
  specFunctions: [],
  specLoading: false,
  hasSpec: false,
  datalistId: 'fn-list',
  decimalsLoading: false,
  decimalsError: null,
  tokenDecimals: null,
  liveThresholdError: null,
  liveFunctionNameError: null,
  onAssetChange: vi.fn(),
  wrapRuleOptions: ['AnyTransaction', 'LargeTransfer'] as any,
}

describe('Rule editor components (registry extraction)', () => {
  it('LargeTransferEditor renders threshold and asset inputs', () => {
    const updateDraft = vi.fn()
    render(<LargeTransferEditor draft={{ type: 'LargeTransfer' } as any} updateDraft={updateDraft} ctx={baseCtx} />)
    expect(screen.getByPlaceholderText('e.g. 10000')).toBeInTheDocument()
    fireEvent.change(screen.getByPlaceholderText('e.g. 10000'), { target: { value: '500' } })
    expect(updateDraft).toHaveBeenCalled()
  })

  it('HighFeeEditor renders stroops threshold', () => {
    const updateDraft = vi.fn()
    render(<HighFeeEditor draft={{ type: 'HighFee' } as any} updateDraft={updateDraft} ctx={baseCtx} />)
    expect(screen.getByPlaceholderText('e.g. 100000')).toBeInTheDocument()
  })

  it('FunctionCalledEditor renders function name input', () => {
    const updateDraft = vi.fn()
    render(<FunctionCalledEditor draft={{ type: 'FunctionCalled' } as any} updateDraft={updateDraft} ctx={baseCtx} />)
    expect(screen.getByPlaceholderText('e.g. transfer')).toBeInTheDocument()
  })

  it('AdminFunctionCalledEditor renders function names input', () => {
    const updateDraft = vi.fn()
    render(<AdminFunctionCalledEditor draft={{ type: 'AdminFunctionCalled' } as any} updateDraft={updateDraft} ctx={baseCtx} />)
    expect(screen.getByPlaceholderText('e.g. set_admin, upgrade, migrate')).toBeInTheDocument()
  })

  it('SourceAccountMatchEditor renders source account input', () => {
    const updateDraft = vi.fn()
    render(<SourceAccountMatchEditor draft={{ type: 'SourceAccountMatch' } as any} updateDraft={updateDraft} ctx={baseCtx} />)
    expect(screen.getByPlaceholderText('e.g. GABC...XYZ')).toBeInTheDocument()
  })

  it('TimeWindowEditor renders hours/weekdays/wrap inputs', () => {
    const updateDraft = vi.fn()
    render(<TimeWindowEditor draft={{ type: 'TimeWindow' } as any} updateDraft={updateDraft} ctx={baseCtx} />)
    expect(screen.getByPlaceholderText('e.g. 9, 10, 11, 14')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('e.g. 0, 1, 2, 3, 4')).toBeInTheDocument()
  })

  it('FunctionCallCountEditor renders function name and count inputs and updates the draft', () => {
    const updateDraft = vi.fn()
    render(<FunctionCallCountEditor draft={{ type: 'FunctionCallCount' }} updateDraft={updateDraft} ctx={baseCtx} />)
    fireEvent.change(screen.getByPlaceholderText('e.g. mint'), { target: { value: 'mint' } })
    expect(updateDraft).toHaveBeenCalledWith({ function_name: 'mint' })
    fireEvent.change(screen.getByPlaceholderText('e.g. 3'), { target: { value: '4' } })
    expect(updateDraft).toHaveBeenCalledWith({ min_count: 4 })
  })

  it('registry maps every rule type and exposes editors for parameterized types', () => {
    expect(Object.keys(RULE_EDITOR_REGISTRY)).toEqual(
      expect.arrayContaining(['AnyTransaction', 'LargeTransfer', 'FunctionCalled', 'AdminFunctionCalled', 'TransactionFailed', 'HighFee', 'SorobanInvocation', 'InsufficientFunds', 'SourceAccountMatch', 'TimeWindow', 'FunctionCallCount'])
    )
    expect(RULE_EDITOR_REGISTRY.LargeTransfer.Editor).toBeTruthy()
    expect(RULE_EDITOR_REGISTRY.FunctionCallCount.Editor).toBeTruthy()
    expect(RULE_EDITOR_REGISTRY.AnyTransaction.Editor).toBeNull()
  })
})
