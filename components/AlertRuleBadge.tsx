'use client'

import { AlertRuleType } from '@/types'
import { useState } from 'react'

interface AlertRuleBadgeProps {
  type: AlertRuleType
  /** Optional token (SAC/token contract ID) for token-denominated LargeTransfer thresholds */
  asset?: string
  /** Optional user-supplied rule name, prefixed onto the tooltip when present. */
  name?: string
  /** Optional FunctionCallCount function name, used to parameterise the tooltip. */
  functionName?: string
  /** Optional FunctionCallCount min_count, used to parameterise the tooltip. */
  minCount?: number
}

const UNKNOWN_STYLE = 'bg-zinc-700/40 text-zinc-300 border-zinc-600'
const UNKNOWN_DESCRIPTION = 'Unrecognised alert rule type'

export const ALERT_RULE_BADGE_STYLES: Record<AlertRuleType, string> = {
  LargeTransfer: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
  AdminFunctionCalled: 'bg-red-500/20 text-red-400 border-red-500/30',
  AnyTransaction: 'bg-blue-500/20 text-blue-400 border-blue-500/30',
  FunctionCalled: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30',
  TransactionFailed: 'bg-rose-500/20 text-rose-400 border-rose-500/30',
  HighFee: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  SorobanInvocation: 'bg-violet-500/20 text-violet-400 border-violet-500/30',
  InsufficientFunds: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  SourceAccountMatch: 'bg-teal-500/20 text-teal-400 border-teal-500/30',
  MultiSigThreshold: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  TimeWindow: 'bg-sky-500/20 text-sky-400 border-sky-500/30',
  LedgerSequenceRange: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
  FunctionCallCount: 'bg-fuchsia-500/20 text-fuchsia-400 border-fuchsia-500/30',
}

export const ALERT_RULE_BADGE_LABELS: Record<AlertRuleType, string> = {
  LargeTransfer: 'Large Transfer',
  AdminFunctionCalled: 'Admin Function',
  AnyTransaction: 'Any Transaction',
  FunctionCalled: 'Function Called',
  TransactionFailed: 'Tx Failed',
  HighFee: 'High Fee',
  SorobanInvocation: 'Soroban Invoke',
  InsufficientFunds: 'Insufficient Funds',
  SourceAccountMatch: 'Source Account',
  MultiSigThreshold: 'MultiSig Threshold',
  TimeWindow: 'Time Window',
  LedgerSequenceRange: 'Ledger Range',
  FunctionCallCount: 'Function Calls',
}

const descriptions: Record<AlertRuleType, string> = {
  LargeTransfer: 'Alert when a transfer exceeds the specified XLM threshold',
  AdminFunctionCalled: 'Alert when admin-level functions are invoked',
  AnyTransaction: 'Alert on any transaction involving this contract',
  FunctionCalled: 'Alert when specific functions are called',
  TransactionFailed: 'Alert when a transaction fails',
  HighFee: 'Alert when a transaction fee exceeds the specified stroops threshold',
  SorobanInvocation: 'Alert on any Soroban contract invocation',
  InsufficientFunds: 'Alert when a transaction fails due to insufficient funds',
  SourceAccountMatch: 'Alert when a transaction originates from a specific account',
  MultiSigThreshold:
    'Alert when a transaction envelope carries more signers than the configured threshold',
  TimeWindow: 'Alert only when transactions occur within specified hours or days',
  LedgerSequenceRange:
    "Alert when the transaction's ledger sequence falls within a configured range",
  FunctionCallCount: 'Alert when a function is called repeatedly within a single transaction',
}

let tooltipIdCounter = 0

export default function AlertRuleBadge({
  type,
  asset,
  name,
  functionName,
  minCount,
}: AlertRuleBadgeProps) {
  const [showTooltip, setShowTooltip] = useState(false)
  const [tooltipId] = useState(() => `alert-rule-tooltip-${++tooltipIdCounter}`)

  const labels = ALERT_RULE_BADGE_LABELS
  const styles = ALERT_RULE_BADGE_STYLES
  const known = Object.prototype.hasOwnProperty.call(labels, type)
  const label = known ? labels[type] : String(type)
  const style = known ? styles[type] : UNKNOWN_STYLE
  const baseDescription = !known
    ? UNKNOWN_DESCRIPTION
    : type === 'LargeTransfer' && asset
      ? 'Alert when a transfer exceeds the specified token threshold'
      : type === 'FunctionCallCount' && functionName && minCount !== undefined
        ? `Alert when ${functionName} is called at least ${minCount} times in a single transaction`
        : descriptions[type]
  const description = name ? `"${name}" — ${baseDescription}` : baseDescription

  return (
    <div className="relative inline-block">
      <span
        tabIndex={0}
        role="img"
        aria-describedby={tooltipId}
        className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border cursor-help focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${style}`}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onFocus={() => setShowTooltip(true)}
        onBlur={() => setShowTooltip(false)}
      >
        {label}
      </span>
      {showTooltip && (
        <div
          id={tooltipId}
          role="tooltip"
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-zinc-800 border border-zinc-700 rounded text-xs text-zinc-200 whitespace-nowrap z-10 pointer-events-none"
        >
          {description}
        </div>
      )}
    </div>
  )
}
