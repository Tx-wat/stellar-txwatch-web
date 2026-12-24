import type { AlertRule, AlertRuleType } from '@/types'
import type { ReactElement } from 'react'
import LargeTransferEditor from './LargeTransferEditor'
import HighFeeEditor from './HighFeeEditor'
import FunctionCalledEditor from './FunctionCalledEditor'
import AdminFunctionCalledEditor from './AdminFunctionCalledEditor'
import SourceAccountMatchEditor from './SourceAccountMatchEditor'
import MultiSigThresholdEditor from './MultiSigThresholdEditor'
import TimeWindowEditor from './TimeWindowEditor'
import LedgerSequenceRangeEditor from './LedgerSequenceRangeEditor'
import FunctionCallCountEditor from './FunctionCallCountEditor'
import type { RuleEditorProps } from './types'

export interface RuleTypeRegistryEntry {
  type: AlertRuleType
  label: string
  example: string
  Editor: ((props: RuleEditorProps) => ReactElement | null) | null
  createEmpty: () => AlertRule
}

const empty = (type: AlertRuleType): AlertRule => ({ type } as AlertRule)

export const RULE_EDITOR_REGISTRY: Record<AlertRuleType, RuleTypeRegistryEntry> = {
  AnyTransaction: {
    type: 'AnyTransaction',
    label: 'AnyTransaction',
    example: 'Alert on every transaction',
    Editor: null,
    createEmpty: () => empty('AnyTransaction'),
  },
  LargeTransfer: {
    type: 'LargeTransfer',
    label: 'LargeTransfer',
    example: 'Alert when transfer amount exceeds threshold',
    Editor: LargeTransferEditor,
    createEmpty: () => empty('LargeTransfer'),
  },
  FunctionCalled: {
    type: 'FunctionCalled',
    label: 'FunctionCalled',
    example: 'Alert when a specific function is called',
    Editor: FunctionCalledEditor,
    createEmpty: () => empty('FunctionCalled'),
  },
  AdminFunctionCalled: {
    type: 'AdminFunctionCalled',
    label: 'AdminFunctionCalled',
    example: 'Alert when admin functions are called',
    Editor: AdminFunctionCalledEditor,
    createEmpty: () => empty('AdminFunctionCalled'),
  },
  TransactionFailed: {
    type: 'TransactionFailed',
    label: 'TransactionFailed',
    example: 'Alert on failed transactions',
    Editor: null,
    createEmpty: () => empty('TransactionFailed'),
  },
  HighFee: {
    type: 'HighFee',
    label: 'HighFee',
    example: 'Alert when a transaction fee exceeds threshold',
    Editor: HighFeeEditor,
    createEmpty: () => empty('HighFee'),
  },
  SorobanInvocation: {
    type: 'SorobanInvocation',
    label: 'SorobanInvocation',
    example: 'Alert on any Soroban contract invocation',
    Editor: null,
    createEmpty: () => empty('SorobanInvocation'),
  },
  InsufficientFunds: {
    type: 'InsufficientFunds',
    label: 'InsufficientFunds',
    example: 'Alert when a transaction fails due to insufficient funds',
    Editor: null,
    createEmpty: () => empty('InsufficientFunds'),
  },
  SourceAccountMatch: {
    type: 'SourceAccountMatch',
    label: 'SourceAccountMatch',
    example: 'Alert when a transaction originates from a specific source account',
    Editor: SourceAccountMatchEditor,
    createEmpty: () => empty('SourceAccountMatch'),
  },
  MultiSigThreshold: {
    type: 'MultiSigThreshold',
    label: 'MultiSigThreshold',
    example: 'Alert when an envelope carries more signers than the configured threshold',
    Editor: MultiSigThresholdEditor,
    createEmpty: () => empty('MultiSigThreshold'),
  },
  TimeWindow: {
    type: 'TimeWindow',
    label: 'TimeWindow',
    example: 'Alert only when transactions occur within specified UTC hours or weekdays',
    Editor: TimeWindowEditor,
    createEmpty: () => empty('TimeWindow'),
  },
  LedgerSequenceRange: {
    type: 'LedgerSequenceRange',
    label: 'LedgerSequenceRange',
    example: "Alert when the transaction's ledger sequence falls within a range",
    Editor: LedgerSequenceRangeEditor,
    createEmpty: () => empty('LedgerSequenceRange'),
  },
  FunctionCallCount: {
    type: 'FunctionCallCount',
    label: 'FunctionCallCount',
    example: 'Alert when a function is called repeatedly in one transaction',
    Editor: FunctionCallCountEditor,
    createEmpty: () => empty('FunctionCallCount'),
  },
}

export const RULE_TYPE_ORDER: AlertRuleType[] = [
  'AnyTransaction',
  'LargeTransfer',
  'FunctionCalled',
  'AdminFunctionCalled',
  'TransactionFailed',
  'HighFee',
  'SorobanInvocation',
  'InsufficientFunds',
  'SourceAccountMatch',
  'MultiSigThreshold',
  'TimeWindow',
  'LedgerSequenceRange',
  'FunctionCallCount',
]

export function getRuleEditor(type: AlertRuleType) {
  return RULE_EDITOR_REGISTRY[type]
}
