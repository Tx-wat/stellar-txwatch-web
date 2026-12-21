import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import {
  ALERT_FEED_ERROR_COPY,
  classifyAlertStorageError,
  summarizeErrorClasses,
} from '@/lib/alertFeedState'
import { STORAGE_KEYS } from '@/lib/storageKeys'

const event = (key: string, error: unknown) => ({
  key,
  rawValue: null,
  error,
  timestamp: '2026-01-01T00:00:00.000Z',
})

describe('classifyAlertStorageError', () => {
  it('ignores events for other storage keys', () => {
    expect(classifyAlertStorageError(event(STORAGE_KEYS.CONTRACTS, new SyntaxError('bad')))).toBeNull()
  })

  it('classifies JSON parse failures as unreadable', () => {
    expect(classifyAlertStorageError(event(STORAGE_KEYS.ALERTS, new SyntaxError('Unexpected token')))).toBe(
      'unreadable',
    )
  })

  it('classifies a non-array payload as unreadable', () => {
    expect(
      classifyAlertStorageError(event(STORAGE_KEYS.ALERTS, new Error('Expected an array of entries'))),
    ).toBe('unreadable')
  })

  it('classifies entry-level validation failures as partial', () => {
    const result = z.object({ id: z.string() }).safeParse({})
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(classifyAlertStorageError(event(STORAGE_KEYS.ALERTS, result.error))).toBe('partial')
    }
  })
})

describe('summarizeErrorClasses', () => {
  it('returns null when there were no errors', () => {
    expect(summarizeErrorClasses([])).toBeNull()
  })

  it('returns the most severe class', () => {
    expect(summarizeErrorClasses(['partial', 'unreadable'])).toBe('unreadable')
    expect(summarizeErrorClasses(['partial'])).toBe('partial')
    expect(summarizeErrorClasses(['unreadable', 'transient'])).toBe('transient')
  })
})

describe('ALERT_FEED_ERROR_COPY', () => {
  it('offers retry only for transient failures and diagnostics for persistent ones', () => {
    expect(ALERT_FEED_ERROR_COPY.transient.action).toBe('retry')
    expect(ALERT_FEED_ERROR_COPY.unreadable.action).toBe('diagnostics')
    expect(ALERT_FEED_ERROR_COPY.partial.action).toBe('diagnostics')
  })
})
