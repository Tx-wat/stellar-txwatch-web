import { en } from './messages/en'

/**
 * i18n groundwork. No translation platform is assumed: dictionaries are plain
 * typed objects, English is the source of truth, and any other locale is a
 * partial overlay that falls back to English key by key.
 */

export const SUPPORTED_LOCALES = ['en'] as const
export type Locale = (typeof SUPPORTED_LOCALES)[number]
export const DEFAULT_LOCALE: Locale = 'en'

export type MessageKey = keyof typeof en
export type Messages = Partial<Record<MessageKey, string>>
export type Params = Record<string, string | number>

/** Base of every `<base>.one` key, e.g. `contracts.footer.rules`. */
export type PluralBase = MessageKey extends infer K
  ? K extends `${infer Base}.one`
    ? Base
    : never
  : never

export const MESSAGES: Record<Locale, Messages> = { en }

export function isSupportedLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value)
}

/** Maps a BCP 47 tag (`en-US`) to a supported locale, falling back to the default. */
export function resolveLocale(value: string | null | undefined): Locale {
  if (!value) return DEFAULT_LOCALE
  const language = value.toLowerCase().split('-')[0]
  return isSupportedLocale(language) ? language : DEFAULT_LOCALE
}

/** Replaces `{name}` placeholders. Unknown placeholders are left as written. */
export function interpolate(template: string, params?: Params): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : placeholder,
  )
}

type Timestamp = number | Date

export interface Translator {
  locale: Locale
  /** Looks up `key` and fills in `{param}` placeholders. */
  t: (key: MessageKey, params?: Params) => string
  /** Picks `<base>.<plural category>` for `count`; `{count}` is always available. */
  tn: (base: PluralBase, count: number, params?: Params) => string
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string
  formatDate: (timestamp: Timestamp) => string
  formatTime: (timestamp: Timestamp) => string
  formatDateTime: (timestamp: Timestamp) => string
}

const DATE_OPTIONS: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'numeric', day: 'numeric' }
const TIME_OPTIONS: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', second: '2-digit' }

/**
 * Builds a translator for `locale`. `overlay` replaces the registered dictionary
 * for that locale (used by tests and by future locale loaders).
 */
export function createTranslator(locale: Locale = DEFAULT_LOCALE, overlay?: Messages): Translator {
  // `undefined` overlay entries mean "not translated yet" and must not shadow English.
  const translated = Object.entries(overlay ?? MESSAGES[locale]).filter(([, value]) => value !== undefined)
  const dictionary: Record<string, string | undefined> = { ...en, ...Object.fromEntries(translated) }
  const plural = new Intl.PluralRules(locale)

  const t: Translator['t'] = (key, params) => interpolate(dictionary[key] ?? key, params)

  const tn: Translator['tn'] = (base, count, params) => {
    const specific = `${base}.${plural.select(count)}`
    const key = (dictionary[specific] !== undefined ? specific : `${base}.other`) as MessageKey
    return t(key, { count, ...params })
  }

  return {
    locale,
    t,
    tn,
    formatNumber: (value, options) => new Intl.NumberFormat(locale, options).format(value),
    formatDate: (timestamp) => new Intl.DateTimeFormat(locale, DATE_OPTIONS).format(timestamp),
    formatTime: (timestamp) => new Intl.DateTimeFormat(locale, TIME_OPTIONS).format(timestamp),
    formatDateTime: (timestamp) =>
      new Intl.DateTimeFormat(locale, { ...DATE_OPTIONS, ...TIME_OPTIONS }).format(timestamp),
  }
}
