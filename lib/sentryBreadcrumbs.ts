import { addBreadcrumb } from '@sentry/nextjs'

interface StorageErrorBreadcrumbContext {
  key: string
  rawValue: string | null
  error: unknown
  timestamp: string
}

/** Max visible prefix/suffix chars when truncating identifiers for breadcrumbs. */
export const IDENTIFIER_VISIBLE_CHARS = 8

export type UserActionType =
  | 'contract.save'
  | 'contract.delete'
  | 'contract.bulk_delete'
  | 'alert.clear'
  | 'import.run'
  | 'export.run'
  | 'webhook.test'

export interface UserActionBreadcrumb {
  action: UserActionType
  contract_id?: string
  transaction_hash?: string
  count?: number
  status?: string
}

export function isSentryEnabled(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN)
}

/**
 * Truncate sensitive/public identifiers for telemetry.
 * Long values keep the first/last 8 chars; short values are returned as-is.
 */
export function truncateIdentifier(value: string, visible: number = IDENTIFIER_VISIBLE_CHARS): string {
  if (!value) return value
  if (value.length <= visible * 2 + 3) return value
  return `${value.slice(0, visible)}...${value.slice(-visible)}`
}

function truncateValue(value: unknown): unknown {
  if (typeof value !== 'string') return value
  // Truncate Stellar-like IDs/hashes and other long identifiers.
  if (value.length > IDENTIFIER_VISIBLE_CHARS * 2 + 3) {
    return truncateIdentifier(value)
  }
  return value
}

function sanitizeData(data: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!data) return data
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    if (value == null) {
      out[key] = value
      continue
    }
    if (typeof value === 'string') {
      if (key === 'rawValue') {
        out[key] = value.slice(0, 200)
      } else if (key.includes('id') || key.includes('hash') || key.includes('contract') || key.includes('account')) {
        out[key] = truncateIdentifier(value)
      } else {
        out[key] = truncateValue(value)
      }
      continue
    }
    out[key] = value
  }
  return out
}

export function addSentryBreadcrumb(breadcrumb: {
  category: string
  message: string
  level?: 'fatal' | 'error' | 'warning' | 'info' | 'debug'
  data?: Record<string, unknown>
}): void {
  if (!isSentryEnabled()) return
  try {
    addBreadcrumb({
      category: breadcrumb.category,
      message: breadcrumb.message,
      level: breadcrumb.level ?? 'info',
      data: sanitizeData(breadcrumb.data),
    })
  } catch {
    // Never let telemetry crash the app
  }
}

export function addStorageErrorBreadcrumb(ctx: StorageErrorBreadcrumbContext): void {
  addSentryBreadcrumb({
    category: 'storage.error',
    message: `Storage parse error for ${ctx.key}`,
    level: 'warning',
    data: {
      key: ctx.key,
      timestamp: ctx.timestamp,
      rawValue: (ctx.rawValue ?? '').slice(0, 200),
      errorName: ctx.error instanceof Error ? ctx.error.name : 'UnknownError',
    },
  })
}

export function trackUserAction(action: UserActionType, data?: UserActionBreadcrumb | Record<string, unknown>): void {
  const payload: Record<string, unknown> = { action, ...(data ?? {}) }
  addSentryBreadcrumb({
    category: 'user.action',
    message: `action:${action}`,
    level: 'info',
    data: payload,
  })
}
