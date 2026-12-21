import { AlertPayload, WatchedContract } from '@/types'
import { escapeCsvCell } from '@/lib/alertCsv'
import { severityForRule } from '@/lib/alertSeverity'

/**
 * Export of a two-contract comparison: identities, alert counts over a
 * period, and the rule-set difference. Only the fields below are copied, so
 * webhook URLs, secrets and notes can never reach an export.
 */

export const COMPARE_EXPORT_PERIODS_DAYS = [7, 30, 90] as const
export type ComparePeriodDays = (typeof COMPARE_EXPORT_PERIODS_DAYS)[number]
export const DEFAULT_COMPARE_PERIOD_DAYS: ComparePeriodDays = 30

export const COMPARE_EXPORT_SCHEMA_VERSION = 1

export interface CompareSideSummary {
  id: string
  label: string
  contract_id: string
  network: string
  alerts_total: number
  alerts_critical: number
  last_alert_at: number | null
}

export interface ComparisonSummary {
  schema_version: number
  exported_at: string
  period: { days: ComparePeriodDays; from: string; to: string }
  a: CompareSideSummary
  b: CompareSideSummary
  rule_set: { only_in_a: string[]; only_in_b: string[]; shared: string[] }
}

function ruleTypes(contract: WatchedContract): Set<string> {
  return new Set((contract.rules ?? []).map((r) => r.type))
}

function summarizeSide(
  contract: WatchedContract,
  alerts: readonly AlertPayload[],
  fromMs: number,
  toMs: number
): CompareSideSummary {
  const inPeriod = alerts.filter((a) => a.timestamp >= fromMs && a.timestamp <= toMs)
  return {
    id: contract.id,
    label: contract.label,
    contract_id: contract.contract_id,
    network: contract.network,
    alerts_total: inPeriod.length,
    alerts_critical: inPeriod.filter((a) => severityForRule(a.rule_triggered) === 'critical').length,
    last_alert_at: inPeriod.reduce<number | null>(
      (latest, a) => (latest === null || a.timestamp > latest ? a.timestamp : latest),
      null
    ),
  }
}

/**
 * Build the comparison summary. `now` is injectable for tests; the period is
 * the `days` ending at `now`.
 */
export function buildComparisonSummary(
  a: { contract: WatchedContract; alerts: readonly AlertPayload[] },
  b: { contract: WatchedContract; alerts: readonly AlertPayload[] },
  days: ComparePeriodDays = DEFAULT_COMPARE_PERIOD_DAYS,
  now: number = Date.now()
): ComparisonSummary {
  const toMs = now
  const fromMs = now - days * 24 * 60 * 60 * 1000
  const typesA = ruleTypes(a.contract)
  const typesB = ruleTypes(b.contract)
  const sorted = (xs: Iterable<string>) => [...xs].sort()
  return {
    schema_version: COMPARE_EXPORT_SCHEMA_VERSION,
    exported_at: new Date(now).toISOString(),
    period: { days, from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString() },
    a: summarizeSide(a.contract, a.alerts, fromMs, toMs),
    b: summarizeSide(b.contract, b.alerts, fromMs, toMs),
    rule_set: {
      only_in_a: sorted([...typesA].filter((t) => !typesB.has(t))),
      only_in_b: sorted([...typesB].filter((t) => !typesA.has(t))),
      shared: sorted([...typesA].filter((t) => typesB.has(t))),
    },
  }
}

/** CSV with one metric per row and one column per contract, plus rule-set rows. */
export function buildComparisonCsv(summary: ComparisonSummary): string {
  const row = (...cells: (string | number | null)[]) =>
    cells.map((c) => escapeCsvCell(c === null ? '' : String(c))).join(',')
  const lines = [
    row('metric', 'contract_a', 'contract_b'),
    row('label', summary.a.label, summary.b.label),
    row('contract_id', summary.a.contract_id, summary.b.contract_id),
    row('network', summary.a.network, summary.b.network),
    row('period_days', summary.period.days, summary.period.days),
    row('alerts_total', summary.a.alerts_total, summary.b.alerts_total),
    row('alerts_critical', summary.a.alerts_critical, summary.b.alerts_critical),
    row('last_alert_at', summary.a.last_alert_at ? new Date(summary.a.last_alert_at).toISOString() : null,
      summary.b.last_alert_at ? new Date(summary.b.last_alert_at).toISOString() : null),
    row('rule_types_only_here', summary.rule_set.only_in_a.join(';'), summary.rule_set.only_in_b.join(';')),
    row('rule_types_shared', summary.rule_set.shared.join(';')),
  ]
  return lines.join('\n') + '\n'
}

export function buildComparisonJson(summary: ComparisonSummary): string {
  return JSON.stringify(summary, null, 2) + '\n'
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'contract'
}

/** txwatch-compare_<label>-<network>_vs_<label>-<network>_<days>d.<ext> */
export function buildComparisonFilename(summary: ComparisonSummary, ext: 'csv' | 'json'): string {
  const side = (s: CompareSideSummary) => `${slug(s.label)}-${slug(s.network)}`
  return `txwatch-compare_${side(summary.a)}_vs_${side(summary.b)}_${summary.period.days}d.${ext}`
}

export function downloadComparison(summary: ComparisonSummary, format: 'csv' | 'json'): void {
  const content = format === 'csv' ? buildComparisonCsv(summary) : buildComparisonJson(summary)
  const type = format === 'csv' ? 'text/csv' : 'application/json'
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = buildComparisonFilename(summary, format)
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 100)
}
