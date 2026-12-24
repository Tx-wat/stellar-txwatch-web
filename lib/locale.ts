/**
 * Locale helpers shared by the formatter modules (issue #845).
 *
 * Callers pass an optional BCP 47 locale (for example 'de-DE'). When it is
 * missing or invalid, formatters fall back to the runtime default so existing
 * output does not change. Intl.NumberFormat instances are cached per
 * locale and precision because building them is expensive.
 */

/** Returns the canonical form of a locale tag, or undefined when it is missing or invalid. */
export function normalizeLocale(input: string | undefined | null): string | undefined {
  if (!input) return undefined
  try {
    return Intl.getCanonicalLocales(input)[0]
  } catch {
    return undefined
  }
}

const numberFormatCache = new Map<string, Intl.NumberFormat>()

function getNumberFormat(locale: string, fractionDigits: number): Intl.NumberFormat {
  const key = `${locale}|${fractionDigits}`
  let formatter = numberFormatCache.get(key)
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    })
    numberFormatCache.set(key, formatter)
  }
  return formatter
}

/**
 * Formats a number with exactly `fractionDigits` decimals.
 * Without a usable locale this is `toFixed`, the legacy output. With a locale,
 * it uses that locale's decimal and grouping separators.
 */
export function formatFixed(value: number, fractionDigits: number, locale?: string): string {
  const resolved = normalizeLocale(locale)
  if (!resolved) return value.toFixed(fractionDigits)
  return getNumberFormat(resolved, fractionDigits).format(value)
}
