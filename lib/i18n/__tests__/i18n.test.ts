import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LOCALE,
  MESSAGES,
  SUPPORTED_LOCALES,
  createTranslator,
  interpolate,
  isSupportedLocale,
  resolveLocale,
} from '@/lib/i18n'
import { alerts } from '@/lib/i18n/messages/alerts'
import { common } from '@/lib/i18n/messages/common'
import { contracts } from '@/lib/i18n/messages/contracts'
import { en } from '@/lib/i18n/messages/en'
import { settings } from '@/lib/i18n/messages/settings'

describe('interpolate', () => {
  it('replaces named placeholders', () => {
    expect(interpolate('Page {page} of {totalPages}', { page: 2, totalPages: 5 })).toBe('Page 2 of 5')
  })

  it('replaces every occurrence of a placeholder', () => {
    expect(interpolate('{a}-{a}', { a: 'x' })).toBe('x-x')
  })

  it('leaves unknown placeholders and templates without params untouched', () => {
    expect(interpolate('Hello {name}', { other: 1 })).toBe('Hello {name}')
    expect(interpolate('Hello {name}')).toBe('Hello {name}')
  })

  it('does not resolve inherited object properties', () => {
    expect(interpolate('{constructor}', {})).toBe('{constructor}')
  })

  it('stringifies numbers, including zero', () => {
    expect(interpolate('{n} items', { n: 0 })).toBe('0 items')
  })
})

describe('locale resolution', () => {
  it('has English as the only supported locale and the default', () => {
    expect(SUPPORTED_LOCALES).toEqual(['en'])
    expect(DEFAULT_LOCALE).toBe('en')
    expect(Object.keys(MESSAGES)).toEqual(['en'])
  })

  it('recognises supported locales', () => {
    expect(isSupportedLocale('en')).toBe(true)
    expect(isSupportedLocale('fr')).toBe(false)
    expect(isSupportedLocale(undefined)).toBe(false)
  })

  it('maps regional tags to their language and falls back to English', () => {
    expect(resolveLocale('en-US')).toBe('en')
    expect(resolveLocale('EN-gb')).toBe('en')
    expect(resolveLocale('fr')).toBe('en')
    expect(resolveLocale('')).toBe('en')
    expect(resolveLocale(null)).toBe('en')
    expect(resolveLocale(undefined)).toBe('en')
  })
})

describe('createTranslator', () => {
  const { t, tn } = createTranslator('en')

  it('returns the English source string', () => {
    expect(t('settings.title')).toBe('Settings')
    expect(t('alerts.sort.newest')).toBe('Newest First')
  })

  it('is the identity on the source language: every key resolves to its dictionary value', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(t(key as keyof typeof en)).toBe(value)
    }
  })

  it('fills params', () => {
    expect(t('settings.test.result.connected', { status: 200 })).toBe('Connected (200)')
    expect(t('contracts.card.select', { label: 'Treasury' })).toBe('Select Treasury')
  })

  it('returns the key for an unknown key', () => {
    expect(t('nope.missing' as keyof typeof en)).toBe('nope.missing')
  })

  it('uses an overlay entry and falls back to English for keys the overlay lacks', () => {
    const overlay = createTranslator('en', { 'settings.title': 'Réglages' })

    expect(overlay.t('settings.title')).toBe('Réglages')
    expect(overlay.t('settings.apiKey.title')).toBe('API Key')
  })

  it('selects plural forms from the locale rules', () => {
    expect(tn('contracts.footer.contracts', 1)).toBe('1 contract')
    expect(tn('contracts.footer.contracts', 0)).toBe('0 contracts')
    expect(tn('contracts.footer.contracts', 2)).toBe('2 contracts')
    expect(tn('contracts.footer.alertsToday', 1)).toBe('1 alert today')
    expect(tn('contracts.footer.alertsToday', 7)).toBe('7 alerts today')
    expect(tn('contracts.footer.rules', 1)).toBe('1 rule')
  })

  it('treats undefined overlay entries as untranslated and keeps the English string', () => {
    const partial = createTranslator('en', { 'contracts.footer.rules.one': undefined })

    expect(partial.t('contracts.footer.rules.one', { count: 1 })).toBe('{count} rule'.replace('{count}', '1'))
    expect(partial.tn('contracts.footer.rules', 1)).toBe('1 rule')
  })

  it('formats numbers, dates and times with Intl for the locale', () => {
    const { formatNumber, formatDate, formatTime, formatDateTime } = createTranslator('en')
    const date = new Date(2026, 4, 29, 15, 4, 5)

    expect(formatNumber(1234.5)).toBe('1,234.5')
    expect(formatNumber(0.256, { style: 'percent' })).toBe('26%')
    expect(formatDate(date)).toBe(date.toLocaleDateString('en'))
    expect(formatDate(date.getTime())).toBe('5/29/2026')
    expect(formatTime(date)).toBe(date.toLocaleTimeString('en'))
    expect(formatDateTime(date)).toBe(date.toLocaleString('en'))
  })
})

describe('dictionary integrity', () => {
  it('has no key defined in more than one feature module', () => {
    const total =
      Object.keys(common).length +
      Object.keys(settings).length +
      Object.keys(alerts).length +
      Object.keys(contracts).length

    expect(Object.keys(en)).toHaveLength(total)
  })

  it('prefixes every key with its feature name', () => {
    for (const key of Object.keys(common)) expect(key.startsWith('common.')).toBe(true)
    for (const key of Object.keys(settings)) expect(key.startsWith('settings.')).toBe(true)
    for (const key of Object.keys(alerts)) expect(key.startsWith('alerts.')).toBe(true)
    for (const key of Object.keys(contracts)) expect(key.startsWith('contracts.')).toBe(true)
  })

  it('defines a .other form for every .one form', () => {
    const keys = Object.keys(en)
    for (const key of keys.filter((k) => k.endsWith('.one'))) {
      expect(keys).toContain(key.replace(/\.one$/, '.other'))
    }
  })

  it('gives both plural forms the {count} param', () => {
    for (const [key, value] of Object.entries(en)) {
      if (/\.(one|other)$/.test(key)) expect(value).toContain('{count}')
    }
  })

  it('uses only well-formed {param} placeholders', () => {
    for (const [key, value] of Object.entries(en)) {
      const braces = (value as string).match(/[{}]/g) ?? []
      const placeholders = (value as string).match(/\{\w+\}/g) ?? []
      expect({ key, balanced: braces.length === placeholders.length * 2 }).toEqual({ key, balanced: true })
    }
  })
})
