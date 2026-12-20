import { Network, WatchedContract } from '@/types'
import { isValidContractId } from '@/lib/stellar'
import { getContracts, saveContract } from '@/lib/storage'

/**
 * Shared CSV contract-import implementation used by both the Contracts list
 * page (`/contracts`) and the Add Contract page (`/contracts/new`).
 *
 * Even though the two pages are written defensively, a shared implementation
 * means the parsing and — importantly — duplicate detection can only ever
 * behave one way.
 */

/** Column order used when the CSV has no header row. */
export const CSV_COLUMNS = ['contract_id', 'label', 'network', 'webhook_url'] as const

export const VALID_NETWORKS: Network[] = ['mainnet', 'testnet', 'futurenet']

/** Maximum label length, matching the add-contract form. */
export const MAX_LABEL_LENGTH = 100

export interface CsvRowError {
  /** 1-based line number in the uploaded file; 0 for whole-file errors. */
  line: number
  message: string
}

/** One structured reconciliation entry for a rejected or duplicated input row. */
export interface CsvReportRow {
  /** 1-based input row number (header counts as row 1 when present). */
  row: number
  /** Field that failed validation, or `duplicate` for already-registered rows. */
  field: string
  /** Human-readable reason the row was rejected. */
  reason: string
  /** Suggested correction so the row can be re-imported. */
  suggestedFix: string
}

export interface CsvImportResult {
  imported: number
  skipped: number
  errors: CsvRowError[]
  /** Structured per-row reconciliation entries (one per failing field). */
  reportRows: CsvReportRow[]
  /** Rows accepted and saved. */
  accepted: number
  /** Rows rejected because the contract was already registered. */
  duplicated: number
  /** Rows rejected for validation failures. */
  rejected: number
}

/** Column order of the downloadable reconciliation report. */
export const REPORT_COLUMNS = ['row', 'field', 'reason', 'suggested_fix'] as const

const MASK = '[redacted]'

/** Patterns that look like secret material and must never be echoed in reports. */
const SECRET_PATTERNS: RegExp[] = [
  /sk_(?:live|test)_[A-Za-z0-9]+/i,
  /rk_(?:live|test)_[A-Za-z0-9]+/i,
  /gh[pousr]_[A-Za-z0-9]{10,}/,
  /xox[abprs]-[A-Za-z0-9-]{10,}/,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(?:secret|token|password|api[_-]?key)\s*[:=]\s*\S+/i,
]

/** Masks any value that looks like secret material; safe identifiers pass through. */
export function maskSecretLike(value: string): string {
  if (!value) return value
  if (SECRET_PATTERNS.some((pattern) => pattern.test(value))) return MASK
  return value
}

/** Escapes a single CSV cell using the shared quoting conventions. */
export function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

/** Serializes reconciliation report rows to CSV text (header + one line per row). */
export function serializeReportCsv(rows: CsvReportRow[]): string {
  const header = REPORT_COLUMNS.join(',')
  const lines = rows.map((row) =>
    [
      String(row.row),
      maskSecretLike(row.field),
      maskSecretLike(row.reason),
      maskSecretLike(row.suggestedFix),
    ]
      .map(escapeCsvCell)
      .join(',')
  )
  return [header, ...lines].join('\n')
}

/** Parses a single CSV line, supporting quoted cells and escaped quotes. */
export function parseCsvLine(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        current += char
      }
    } else if (char === '"') {
      inQuotes = true
    } else if (char === ',') {
      cells.push(current)
      current = ''
    } else {
      current += char
    }
  }
  cells.push(current)
  return cells.map((cell) => cell.trim())
}

function isValidWebhookUrl(value: string): boolean {
  if (!value) return false
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** Identity of a watched contract: the same contract may exist on several networks. */
export function contractKey(contractId: string, network: string): string {
  return `${contractId}:${network}`
}

/**
 * Parses CSV text and saves every valid, not-yet-registered row.
 *
 * A row is skipped (never silently duplicated) when its `contract_id:network`
 * pair already exists in storage or was imported earlier in the same file.
 *
 * @param text Raw CSV contents.
 * @param existing Contracts already registered; defaults to the current store.
 * @returns Counts plus one error entry per skipped row.
 */
export function importContractsFromCsv(
  text: string,
  existing: WatchedContract[] = getContracts()
): CsvImportResult {
  const errors: CsvRowError[] = []
  const reportRows: CsvReportRow[] = []
  let imported = 0
  let skipped = 0
  let duplicated = 0
  let rejected = 0

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  if (lines.length === 0) {
    return {
      imported: 0,
      skipped: 0,
      errors: [{ line: 0, message: 'CSV file is empty' }],
      reportRows: [],
      accepted: 0,
      duplicated: 0,
      rejected: 0,
    }
  }

  const header = parseCsvLine(lines[0]).map((cell) => cell.toLowerCase())
  const hasHeader = header.includes('contract_id')
  const dataLines = hasHeader ? lines.slice(1) : lines
  const startLine = hasHeader ? 2 : 1

  if (hasHeader) {
    const missing = CSV_COLUMNS.filter((column) => !header.includes(column))
    if (missing.length > 0) {
      return {
        imported: 0,
        skipped: 0,
        errors: [{ line: 1, message: `Missing column(s): ${missing.join(', ')}` }],
        reportRows: [],
        accepted: 0,
        duplicated: 0,
        rejected: 0,
      }
    }
  }

  const colIndex = (name: string) =>
    hasHeader ? header.indexOf(name) : CSV_COLUMNS.indexOf(name as (typeof CSV_COLUMNS)[number])

  const seen = new Set(existing.map((c) => contractKey(c.contract_id, c.network)))

  dataLines.forEach((line, idx) => {
    const lineNumber = startLine + idx
    const cells = parseCsvLine(line)
    const get = (column: string) => cells[colIndex(column)] ?? ''

    const contractId = get('contract_id')
    const label = get('label')
    const network = get('network').toLowerCase()
    const webhookUrl = get('webhook_url')

    const rowIssues: string[] = []
    const rowReport: CsvReportRow[] = []
    const addIssue = (field: string, reason: string, suggestedFix: string) => {
      rowIssues.push(reason)
      rowReport.push({ row: lineNumber, field, reason, suggestedFix })
    }

    if (!contractId) {
      addIssue('contract_id', 'contract_id is required', 'Provide a Stellar contract ID (starts with C)')
    } else if (!isValidContractId(contractId)) {
      addIssue(
        'contract_id',
        `invalid contract_id "${maskSecretLike(contractId)}"`,
        'Use a valid Stellar contract ID (starts with C, 56 characters)'
      )
    }
    if (!label) {
      addIssue('label', 'label is required', 'Provide a short label for the contract')
    } else if (label.length > MAX_LABEL_LENGTH) {
      addIssue(
        'label',
        `label must be ${MAX_LABEL_LENGTH} characters or less`,
        `Shorten the label to ${MAX_LABEL_LENGTH} characters or fewer`
      )
    }
    if (!network) {
      addIssue('network', 'network is required', `Use one of: ${VALID_NETWORKS.join(', ')}`)
    } else if (!VALID_NETWORKS.includes(network as Network)) {
      addIssue(
        'network',
        `invalid network "${maskSecretLike(network)}"`,
        `Use one of: ${VALID_NETWORKS.join(', ')}`
      )
    }
    if (!webhookUrl) {
      addIssue('webhook_url', 'webhook_url is required', 'Provide an http(s) webhook URL')
    } else if (!isValidWebhookUrl(webhookUrl)) {
      addIssue('webhook_url', 'invalid webhook_url', 'Provide an http(s) webhook URL')
    }

    if (rowIssues.length === 0) {
      const key = contractKey(contractId, network)
      if (seen.has(key)) {
        addIssue(
          'duplicate',
          `duplicate contract already registered (${maskSecretLike(contractId)} on ${network})`,
          'Remove this row or change the network to register it separately'
        )
      }
    }

    if (rowIssues.length > 0) {
      skipped++
      if (rowReport.some((entry) => entry.field === 'duplicate')) {
        duplicated++
      } else {
        rejected++
      }
      errors.push({ line: lineNumber, message: rowIssues.join('; ') })
      reportRows.push(...rowReport)
      return
    }

    const now = Date.now()
    saveContract({
      id: crypto.randomUUID(),
      label,
      contract_id: contractId,
      network: network as Network,
      rules: [],
      webhook_url: webhookUrl,
      created_at: now,
      updated_at: now,
    })
    seen.add(contractKey(contractId, network))
    imported++
  })

  return {
    imported,
    skipped,
    errors,
    reportRows,
    accepted: imported,
    duplicated,
    rejected,
  }
}
