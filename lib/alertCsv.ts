import type { AlertPayload, WatchedContract } from '@/types'

export type AlertCsvColumnId =
  | 'time'
  | 'contract'
  | 'network'
  | 'rule'
  | 'rule_name'
  | 'tx_hash'
  | 'function'
  | 'amount'
  | 'delivery_status'
  | 'retry_count'
  | 'last_attempt'
  | 'latency'
  | 'memo'
  | 'source_account'

export interface AlertCsvContext {
  contractMap?: Record<string, WatchedContract | undefined>
}

export interface AlertCsvColumn {
  id: AlertCsvColumnId
  label: string
  get: (alert: AlertPayload, ctx: AlertCsvContext) => string
}

function formatLatency(ms: number | undefined): string {
  if (ms === undefined) return 'N/A'
  if (ms < 1000) return `${ms} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

/**
 * CSV timestamp semantics: exported time cells are always absolute UTC
 * ISO-8601 strings, regardless of the on-screen UTC/local toggle, so exports
 * are stable and machine-parseable.
 */
export function formatCsvTimestamp(ms: number): string {
  return new Date(ms).toISOString()
}

export const ALERT_CSV_COLUMNS: AlertCsvColumn[] = [
  { id: 'time', label: 'Time', get: (a) => formatCsvTimestamp(a.timestamp) },
  {
    id: 'contract',
    label: 'Contract',
    get: (a, ctx) => ctx.contractMap?.[a.contract_id]?.label || a.contract_id,
  },
  { id: 'network', label: 'Network', get: (a) => a.network },
  { id: 'rule', label: 'Rule', get: (a) => a.rule_triggered },
  { id: 'rule_name', label: 'Rule Name', get: (a) => a.rule_name ?? '' },
  { id: 'tx_hash', label: 'Tx Hash', get: (a) => a.transaction_hash },
  { id: 'function', label: 'Function', get: (a) => a.function_name ?? 'N/A' },
  { id: 'amount', label: 'Amount', get: (a) => (a.amount !== undefined ? `${a.amount} XLM` : 'N/A') },
  { id: 'delivery_status', label: 'Delivery Status', get: (a) => a.delivery_status ?? 'unknown' },
  {
    id: 'retry_count',
    label: 'Retry Count',
    get: (a) => (a.delivery_retry_count !== undefined ? String(a.delivery_retry_count) : 'N/A'),
  },
  {
    id: 'last_attempt',
    label: 'Last Attempt',
    get: (a) => (a.delivery_last_attempt ? formatCsvTimestamp(a.delivery_last_attempt) : 'N/A'),
  },
  { id: 'latency', label: 'Latency', get: (a) => formatLatency(a.delivery_ms) },
  { id: 'memo', label: 'Memo', get: (a: any) => a.memo ?? '' },
  { id: 'source_account', label: 'Source Account', get: (a: any) => a.source_account ?? '' },
]

export const DEFAULT_ALERT_CSV_COLUMN_IDS: AlertCsvColumnId[] = [
  'time',
  'contract',
  'network',
  'rule',
  'rule_name',
  'tx_hash',
  'function',
  'amount',
  'delivery_status',
  'retry_count',
  'last_attempt',
  'latency',
]

const COLUMN_BY_ID = new Map(ALERT_CSV_COLUMNS.map((c) => [c.id, c]))

export function resolveAlertCsvColumns(selectedIds?: readonly string[] | null): AlertCsvColumn[] {
  if (!selectedIds || selectedIds.length === 0) {
    return DEFAULT_ALERT_CSV_COLUMN_IDS.map((id) => COLUMN_BY_ID.get(id)!).filter(Boolean)
  }
  const cols = selectedIds
    .map((id) => COLUMN_BY_ID.get(id as AlertCsvColumnId))
    .filter((c): c is AlertCsvColumn => !!c)
  return cols.length > 0 ? cols : DEFAULT_ALERT_CSV_COLUMN_IDS.map((id) => COLUMN_BY_ID.get(id)!).filter(Boolean)
}

/** Escape a CSV cell. Neutralizes formula injection and quotes safely. */
export function escapeCsvCell(value: string): string {
  let v = String(value ?? '')
  // Neutralize spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(v)) {
    v = `'${v}`
  }
  return `"${v.replace(/"/g, '""')}"`
}

export function buildAlertCsv(
  alerts: AlertPayload[],
  ctx: AlertCsvContext = {},
  selectedIds?: readonly string[] | null,
): string {
  const columns = resolveAlertCsvColumns(selectedIds)
  const header = columns.map((c) => escapeCsvCell(c.label))
  const rows = alerts.map((alert) => columns.map((c) => escapeCsvCell(c.get(alert, ctx))))
  return [header, ...rows].map((r) => r.join(',')).join('\n')
}

export interface AlertCsvFilenameFilters {
  network?: string | null
  contractLabel?: string | null
  contractId?: string | null
  dateFrom?: string | null
  dateTo?: string | null
}

function sanitizeFilenamePart(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

export function buildAlertCsvFilename(filters: AlertCsvFilenameFilters = {}): string {
  const parts = ['txwatch-alerts']
  const network = filters.network && filters.network !== 'all' ? sanitizeFilenamePart(filters.network) : ''
  if (network) parts.push(network)

  const contract = sanitizeFilenamePart(filters.contractLabel || filters.contractId || '')
  if (contract) parts.push(contract)

  const from = filters.dateFrom?.slice(0, 10)
  const to = filters.dateTo?.slice(0, 10)
  if (from && to) {
    parts.push(from === to ? from : `${from}_to_${to}`)
  } else if (from) {
    parts.push(`from-${from}`)
  } else if (to) {
    parts.push(`to-${to}`)
  } else {
    parts.push(new Date().toISOString().slice(0, 10))
  }

  return `${parts.join('-')}.csv`
}

export function downloadAlertCsv(
  alerts: AlertPayload[],
  ctx: AlertCsvContext = {},
  selectedIds?: readonly string[] | null,
  filters: AlertCsvFilenameFilters = {},
): void {
  const csv = buildAlertCsv(alerts, ctx, selectedIds)
  const blob = new Blob([csv], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = buildAlertCsvFilename(filters)
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 100)
}
