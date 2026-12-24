import { AlertPayload } from '@/types'

/**
 * Severity classification of alert rule types, used to rank contracts by how
 * much critical activity they produce.
 *
 * This is product policy, not derived data: changing a rule's class changes
 * contract ordering in the "Alert Severity" sort. Rule types not listed here
 * default to `routine`.
 */
export type AlertSeverity = 'critical' | 'routine'

export const RULE_TYPE_SEVERITY: Readonly<Record<string, AlertSeverity>> = {
  // Could move funds, grant control, or indicates an execution failure.
  LargeTransfer: 'critical',
  AdminFunctionCalled: 'critical',
  TransactionFailed: 'critical',
  InsufficientFunds: 'critical',
  // High-volume or informational activity.
  AnyTransaction: 'routine',
  FunctionCalled: 'routine',
  SorobanInvocation: 'routine',
  HighFee: 'routine',
  SourceAccountMatch: 'routine',
  TimeWindow: 'routine',
}

export function severityForRule(ruleTriggered: string): AlertSeverity {
  return RULE_TYPE_SEVERITY[ruleTriggered] ?? 'routine'
}

export interface SeverityMix {
  critical: number
  total: number
}

/** Critical and total alert counts per contract, keyed by contract_id. */
export function selectSeverityMixByContract(
  alerts: readonly AlertPayload[]
): Record<string, SeverityMix> {
  const mix: Record<string, SeverityMix> = {}
  for (const alert of alerts) {
    const entry = (mix[alert.contract_id] ??= { critical: 0, total: 0 })
    entry.total += 1
    if (severityForRule(alert.rule_triggered) === 'critical') entry.critical += 1
  }
  return mix
}
