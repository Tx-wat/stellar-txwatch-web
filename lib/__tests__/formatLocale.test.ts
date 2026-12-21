import { describe, it, expect } from 'vitest'
import { formatFixed, normalizeLocale } from '../locale'
import { formatAmount, formatAmountCompact, formatAmountValue } from '../formatAmount'
import { formatDate, formatDateTime } from '../format'

// 2026-05-29T23:30:00Z: late enough that Asia/Tokyo is already the 30th.
const SAMPLE_TS = Date.UTC(2026, 4, 29, 23, 30)
const LOCALES = ['en-US', 'de-DE'] as const

describe('normalizeLocale', () => {
  it('canonicalises a valid tag', () => {
    expect(normalizeLocale('en-us')).toBe('en-US')
  })

  it('returns undefined for missing or invalid tags', () => {
    expect(normalizeLocale(undefined)).toBeUndefined()
    expect(normalizeLocale('')).toBeUndefined()
    expect(normalizeLocale('not_a_locale!!')).toBeUndefined()
  })
})

describe('formatFixed', () => {
  it('keeps the legacy toFixed output without a locale', () => {
    expect(formatFixed(1234.5, 2)).toBe('1234.50')
  })

  it.each([
    ['en-US', '1,234.50'],
    ['de-DE', '1.234,50'],
  ])('uses %s separators', (locale, expected) => {
    expect(formatFixed(1234.5, 2, locale)).toBe(expected)
  })

  it('falls back to the legacy output for an invalid locale', () => {
    expect(formatFixed(1234.5, 2, 'not_a_locale!!')).toBe('1234.50')
  })
})

describe('formatAmount with locale', () => {
  it.each(LOCALES)('keeps 7-decimal XLM precision in %s', (locale) => {
    expect(formatAmount('1', 'XLM', false, undefined, locale)).toMatch(/^1[.,]0000000 XLM$/)
  })

  it('applies locale separators to large amounts', () => {
    expect(formatAmount('1234.5', 'XLM', false, undefined, 'en-US')).toBe('1,234.5000000 XLM')
    expect(formatAmount('1234.5', 'XLM', false, undefined, 'de-DE')).toBe('1.234,5000000 XLM')
  })

  it('converts stroops before localising', () => {
    expect(formatAmount('12345000000', 'XLM', true, undefined, 'de-DE')).toBe('1.234,5000000 XLM')
  })

  it('keeps custom token decimals in a locale', () => {
    expect(formatAmount('1500000', 'MYTOKEN', true, 6, 'de-DE')).toBe('1,500000 MYTOKEN')
  })

  it('keeps the legacy output when the locale is invalid', () => {
    expect(formatAmount('1', 'XLM', false, undefined, 'not_a_locale!!')).toBe('1.0000000 XLM')
  })

  it('keeps the dash for a missing amount in every locale', () => {
    expect(formatAmount(null, 'XLM', false, undefined, 'de-DE')).toBe('— XLM')
  })

  it('formatAmountValue drops the label in a locale', () => {
    expect(formatAmountValue('1234.5', 'XLM', false, undefined, 'de-DE')).toBe('1.234,5000000')
  })

  it('formatAmountCompact localises the abbreviated value', () => {
    expect(formatAmountCompact(1500, 'XLM', false, undefined, 'de-DE')).toBe('1,50K XLM')
    expect(formatAmountCompact(1500, 'XLM', false, undefined, 'en-US')).toBe('1.50K XLM')
  })
})

describe('date formatters with locale and time zone', () => {
  it('uses the legacy runtime output with no options', () => {
    expect(formatDate(SAMPLE_TS)).toBe(new Date(SAMPLE_TS).toLocaleDateString())
    expect(formatDateTime(SAMPLE_TS)).toBe(new Date(SAMPLE_TS).toLocaleString())
  })

  it('formats in UTC regardless of the runtime zone', () => {
    expect(formatDate(SAMPLE_TS, { locale: 'en-US', timeZone: 'UTC' })).toBe('5/29/2026')
  })

  it('moves the calendar day for a named zone', () => {
    expect(formatDate(SAMPLE_TS, { locale: 'en-US', timeZone: 'Asia/Tokyo' })).toBe('5/30/2026')
  })

  it.each(LOCALES)('formats date-time in UTC with the requested %s locale', (locale) => {
    const localised = formatDateTime(SAMPLE_TS, { locale, timeZone: 'UTC' })
    expect(localised).toContain('2026')
    expect(localised).toBe(new Date(SAMPLE_TS).toLocaleString(locale, { timeZone: 'UTC' }))
  })

  it('ignores an invalid locale and uses the runtime default', () => {
    expect(formatDate(SAMPLE_TS, { locale: 'not_a_locale!!' })).toBe(
      new Date(SAMPLE_TS).toLocaleDateString()
    )
  })
})
