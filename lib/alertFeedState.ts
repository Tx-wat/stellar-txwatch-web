import { z } from 'zod'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import type { StorageErrorContext } from '@/lib/storageLogger'

/**
 * Failure classes for the global alert feed. Each class has a different remedy:
 * - transient:  storage could not be read right now; retrying may succeed.
 * - unreadable: the stored alert payload is corrupt; registering rules will not fix it.
 * - partial:    some stored entries failed validation and are hidden.
 */
export type AlertFeedErrorClass = 'transient' | 'unreadable' | 'partial'

export type AlertFeedState =
  | { status: 'loading' }
  | { status: 'loaded'; errorClass: AlertFeedErrorClass | null }

/**
 * Maps a storage error event to a feed error class. Returns null for events
 * about other keys, so the feed only reacts to its own data.
 */
export function classifyAlertStorageError(ctx: StorageErrorContext): AlertFeedErrorClass | null {
  if (ctx.key !== STORAGE_KEYS.ALERTS) return null
  // Per-entry schema failures arrive as ZodError; everything else (bad JSON, non-array payload) is unreadable.
  return ctx.error instanceof z.ZodError ? 'partial' : 'unreadable'
}

/** Most severe class wins. Transient is checked first because it means nothing was read. */
const SEVERITY: readonly AlertFeedErrorClass[] = ['transient', 'unreadable', 'partial']

export function summarizeErrorClasses(classes: readonly AlertFeedErrorClass[]): AlertFeedErrorClass | null {
  return SEVERITY.find((c) => classes.includes(c)) ?? null
}

export const ALERT_FEED_ERROR_COPY: Record<
  AlertFeedErrorClass,
  { title: string; body: string; action: 'retry' | 'diagnostics' }
> = {
  transient: {
    title: 'Alert history could not be loaded',
    body: 'Browser storage was unavailable. Try again.',
    action: 'retry',
  },
  unreadable: {
    title: 'Alert history is unreadable',
    body: 'Stored alert data could not be parsed, so no alerts are shown. Inspect storage diagnostics in Settings.',
    action: 'diagnostics',
  },
  partial: {
    title: 'Some alerts could not be read',
    body: 'Part of the stored alert history failed validation and is hidden. Inspect storage diagnostics in Settings.',
    action: 'diagnostics',
  },
}
