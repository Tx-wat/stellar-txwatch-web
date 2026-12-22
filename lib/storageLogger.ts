import { captureException } from '@sentry/nextjs'

export type StorageErrorHandler = (context: StorageErrorContext) => void

export interface StorageErrorContext {
  key: string
  rawValue: string | null
  error: unknown
  timestamp: string
}

const errorHandlers: StorageErrorHandler[] = []

export function onStorageError(handler: StorageErrorHandler): () => void {
  errorHandlers.push(handler)
  return () => {
    const index = errorHandlers.indexOf(handler)
    if (index !== -1) errorHandlers.splice(index, 1)
  }
}

export function clearStorageErrorHandlers(): void {
  errorHandlers.length = 0
}

function forwardToSentry(ctx: StorageErrorContext): void {
  // Read the DSN at call time so tests (and runtime configuration changes)
  // are honoured without re-importing the module.
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return

  try {
    captureException(ctx.error, {
      tags: { source: 'storageLogger' },
      extra: {
        key: ctx.key,
        timestamp: ctx.timestamp,
        rawValue: (ctx.rawValue ?? '').slice(0, 200),
      },
    })
  } catch {
    // Never let Sentry reporting crash the app
  }
}

function isDevelopment(): boolean {
  return typeof process === 'undefined' || process.env.NODE_ENV !== 'production'
}

/** Report a storage error to the console, Sentry, and registered handlers. */
export function emitStorageError(ctx: StorageErrorContext): void {
  const debugEnabled =
    typeof process !== 'undefined' && process.env.DEBUG_STORAGE === 'true'
  if (isDevelopment() || debugEnabled) {
    console.warn(
      `[storage] Parse error for key "${ctx.key}" at ${ctx.timestamp}:`,
      ctx.error,
      '\nRaw value (first 200 chars):',
      (ctx.rawValue ?? '').slice(0, 200),
    )
  }

  forwardToSentry(ctx)

  for (const handler of errorHandlers) {
    try {
      handler(ctx)
    } catch {
      // Never let a handler crash the app
    }
  }
}

export interface StorageWriteErrorContext {
  key: string
  /** Name of the mutation that failed, e.g. "saveContract", "addAlert". */
  action: string
  error: unknown
  timestamp: string
  /** Replays the exact write that failed. Absent when there's nothing sensible to retry. */
  retry?: () => void
}

export type StorageWriteErrorHandler = (context: StorageWriteErrorContext) => void

const writeErrorHandlers: StorageWriteErrorHandler[] = []

export function onStorageWriteError(handler: StorageWriteErrorHandler): () => void {
  writeErrorHandlers.push(handler)
  return () => {
    const index = writeErrorHandlers.indexOf(handler)
    if (index !== -1) writeErrorHandlers.splice(index, 1)
  }
}

export function clearStorageWriteErrorHandlers(): void {
  writeErrorHandlers.length = 0
}

/**
 * Report a failed localStorage write (quota exceeded, serialization error) to
 * the console, Sentry, and registered handlers. Separate from
 * emitStorageError (which is for *read*-side parse failures) so toast-bridge
 * consumers (#749) don't also have to filter out unrelated parse noise.
 */
export function emitStorageWriteError(ctx: StorageWriteErrorContext): void {
  if (isDevelopment()) {
    console.warn(`[storage] Write failed for key "${ctx.key}" (action: ${ctx.action}):`, ctx.error)
  }

  if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
    try {
      captureException(ctx.error, {
        tags: { source: 'storageLogger', action: ctx.action },
        extra: { key: ctx.key, timestamp: ctx.timestamp },
      })
    } catch {
      // Never let Sentry reporting crash the app
    }
  }

  for (const handler of writeErrorHandlers) {
    try {
      handler(ctx)
    } catch {
      // Never let a handler crash the app
    }
  }
}

export function safeParseStorage<T>(
  key: string,
  fallback: T,
  // eslint-disable-next-line no-restricted-properties -- ADR-0001 sanctioned storage-layer access
  storage: Pick<Storage, 'getItem'> | undefined = typeof window !== 'undefined' ? window.localStorage : undefined,
): T {
  if (!storage) return fallback
  const raw = storage.getItem(key)

  if (raw === null) {
    return fallback
  }

  try {
    return JSON.parse(raw) as T
  } catch (error) {
    emitStorageError({
      key,
      rawValue: raw,
      error,
      timestamp: new Date().toISOString(),
    })
    return fallback
  }
}
