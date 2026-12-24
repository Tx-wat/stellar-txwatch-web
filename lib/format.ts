import { AlertRule } from '@/types'
import { truncateId } from '@/lib/stellar'
import { normalizeLocale } from '@/lib/locale'
export { truncateId as formatId } from '@/lib/stellar'

/**
 * Options shared by the date formatters.
 * - `locale`: BCP 47 tag such as 'de-DE'. Omitted or invalid means the runtime default.
 * - `timeZone`: IANA zone such as 'UTC' or 'Asia/Tokyo'. Omitted means the local zone.
 */
export interface DateFormatOptions {
  locale?: string
  timeZone?: string
}

function toDateLocaleOptions(options: DateFormatOptions): Intl.DateTimeFormatOptions | undefined {
  return options.timeZone ? { timeZone: options.timeZone } : undefined
}

/**
 * Shared formatting helpers for dates used across the app.
 * For ID truncation use truncateId() from @/lib/stellar.
 *
 * Note: formatDate/formatDateTime use the browser's local timezone unless a
 * `timeZone` option is passed. Components that need to respect the user's
 * UTC/local toggle should use useTimezone() from @/components/TimezoneProvider.
 * See docs/FORMATTING.md for the formatter contract.
 */

/** Formats a Unix ms timestamp as a locale date string (e.g. "5/29/2026"). */
export function formatDate(timestamp: number, options: DateFormatOptions = {}): string {
  return new Date(timestamp).toLocaleDateString(
    normalizeLocale(options.locale),
    toDateLocaleOptions(options)
  )
}

/** Formats a Unix ms timestamp as a locale date+time string. */
export function formatDateTime(timestamp: number, options: DateFormatOptions = {}): string {
  return new Date(timestamp).toLocaleString(
    normalizeLocale(options.locale),
    toDateLocaleOptions(options)
  )
}

/** Formats a Unix ms timestamp as a relative time string (e.g. "3 days ago", "just now"). */
export function formatRelativeTime(timestamp: number, now: number = Date.now()): string {
  const diffMs = now - timestamp
  if (diffMs < 0) return 'just now'
  const diffSec = Math.floor(diffMs / 1000)
  if (diffSec < 60) return 'just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} ${diffMin === 1 ? 'minute' : 'minutes'} ago`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? 'hour' : 'hours'} ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 30) return `${diffDays} ${diffDays === 1 ? 'day' : 'days'} ago`
  const diffMonths = Math.floor(diffDays / 30)
  if (diffMonths < 12) return `${diffMonths} ${diffMonths === 1 ? 'month' : 'months'} ago`
  const diffYears = Math.floor(diffDays / 365)
  return `${diffYears} ${diffYears === 1 ? 'year' : 'years'} ago`
}


/** Formats an alert rule as a human-readable summary string. */
export function formatRuleSummary(rule: AlertRule): string {
  switch (rule.type) {
    case 'LargeTransfer':
      // Token-denominated thresholds show the raw token amount and a truncated token ID.
      return rule.asset
        ? `>= ${rule.threshold} (${truncateId(rule.asset)})`
        : `>= ${rule.threshold_xlm} XLM`
    case 'HighFee':
      return `> ${rule.threshold_stroops} stroops`
    case 'FunctionCalled':
      return rule.function_name || 'function'
    case 'FunctionCallCount':
      if (rule.function_name && rule.min_count !== undefined) return `${rule.function_name} >= ${rule.min_count} calls`
      return rule.function_name || (rule.min_count !== undefined ? `>= ${rule.min_count} calls` : 'function calls')
    case 'AdminFunctionCalled':
      return rule.function_names?.join(', ') || 'admin functions'
    case 'SourceAccountMatch':
      return rule.source_account ? `source: ${rule.source_account.slice(0, 8)}…` : 'source account'
    case 'MultiSigThreshold':
      return rule.min_signers !== undefined
        ? `MultiSigThreshold(>${rule.min_signers} signers)`
        : 'MultiSigThreshold'
    case 'TimeWindow': {
      const parts: string[] = []
      if (rule.hours_utc?.length) parts.push(`hours: ${rule.hours_utc.join(',')}`)
      if (rule.weekdays?.length) parts.push(`days: ${rule.weekdays.join(',')}`)
      if (rule.wrap_rule) parts.push(`wraps: ${rule.wrap_rule}`)
      return parts.join(' · ') || 'time window'
    }
    case 'LedgerSequenceRange':
      return rule.ledger_from !== undefined && rule.ledger_to !== undefined
        ? `Ledger ${rule.ledger_from}–${rule.ledger_to}`
        : 'ledger range'
    default:
      return ''
  }
}

/**
 * Serialises an array of AlertRule objects to a TOML snippet using the
 * [[rules]] array-of-tables format expected by stellar-txwatch-core.
 *
 * Example output:
 * ```toml
 * [[rules]]
 * type = "AnyTransaction"
 *
 * [[rules]]
 * type = "LargeTransfer"
 * threshold_xlm = 10000.0
 * ```
 */
export function exportRulesToToml(rules: AlertRule[]): string {
  if (rules.length === 0) return '# No rules configured\n'

  const quote = (value: string) => `"${value.replace(/"/g, '\\"')}"`

  return rules
    .map((rule) => {
      const lines: string[] = ['[[rules]]', `type = "${rule.type}"`]

      if (rule.name) {
        lines.push(`name = ${quote(rule.name)}`)
      }

      if (rule.type === 'LargeTransfer') {
        if (rule.asset) {
          lines.push(`asset = ${quote(rule.asset)}`)
          if (rule.threshold != null) {
            lines.push(`threshold = ${rule.threshold}`)
          }
        } else if (rule.threshold_xlm != null) {
          lines.push(`threshold_xlm = ${rule.threshold_xlm}`)
        }
      }

      if (rule.type === 'MultiSigThreshold' && rule.min_signers != null) {
        lines.push(`min_signers = ${rule.min_signers}`)
      }

      if (rule.type === 'FunctionCalled' && rule.function_name) {
        lines.push(`function_name = ${quote(rule.function_name)}`)
      }

      if (rule.type === 'FunctionCallCount') {
        if (rule.function_name) {
          lines.push(`function_name = "${rule.function_name}"`)
        }
        if (rule.min_count != null) {
          lines.push(`min_count = ${rule.min_count}`)
        }
      }

      if (rule.type === 'AdminFunctionCalled' && rule.function_names?.length) {
        const names = rule.function_names.map(quote).join(', ')
        lines.push(`function_names = [${names}]`)
      }

      if (rule.type === 'HighFee' && rule.threshold_stroops != null) {
        lines.push(`threshold_stroops = ${rule.threshold_stroops}`)
      }

      if (rule.type === 'SourceAccountMatch' && rule.source_account) {
        lines.push(`source_account = ${quote(rule.source_account)}`)
      }

      if (rule.type === 'TimeWindow') {
        if (rule.hours_utc?.length) lines.push(`hours_utc = [${rule.hours_utc.join(', ')}]`)
        if (rule.weekdays?.length) lines.push(`weekdays = [${rule.weekdays.join(', ')}]`)
        if (rule.wrap_rule) lines.push(`wrap_rule = ${quote(rule.wrap_rule)}`)
      }

      return lines.join('\n')
    })
    .join('\n\n')
    .concat('\n')
}
