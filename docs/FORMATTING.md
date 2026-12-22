# Formatting contract

This document defines how the app formats amounts and dates. It covers the formatter modules in `lib/format.ts`, `lib/formatAmount.ts` and `lib/locale.ts` (issue #845).

## Locale

Every formatter takes an optional BCP 47 `locale` (for example `'en-US'` or `'de-DE'`).

- A missing or invalid tag falls back to the runtime default. Existing output does not change.
- `normalizeLocale()` canonicalises a tag, or returns `undefined` when the tag is invalid.
- `Intl.NumberFormat` instances are cached per locale and precision in `lib/locale.ts`. Do not build `Intl` objects inside components.

## Amounts

| Function | Signature (trailing args) | Notes |
|---|---|---|
| `formatAmount` | `(raw, asset = 'XLM', stroops = false, decimals?, locale?)` | Full precision. XLM and `native` use 7 decimals, USDC uses 2, and unknown assets use 7 unless `decimals` is given. |
| `formatAmountValue` | same | Same value without the asset label. |
| `formatAmountCompact` | same | Abbreviates to `K` or `M` with 2 decimals, independent of asset precision. |

Precision rules are the same in every locale. Only the decimal and grouping separators change.

A missing amount (`null`, `undefined` or `NaN`) renders as `— <ASSET>`, never as `NaN` (#647).

## Dates

| Function | Signature | Notes |
|---|---|---|
| `formatDate` | `(timestamp, { locale?, timeZone? } = {})` | Locale date string. |
| `formatDateTime` | `(timestamp, { locale?, timeZone? } = {})` | Locale date and time string. |

- With no `timeZone`, output uses the browser's local zone.
- For UTC display, pass `timeZone: 'UTC'`, or use `useTimezone()` from `components/TimezoneProvider.tsx`, which follows the user's local/UTC toggle.
- `formatRelativeTime` is English-only and has no locale parameter yet.

## Testing

- `lib/__tests__/formatLocale.test.ts` covers at least two locales (`en-US`, `de-DE`) and both time zone modes (runtime local and explicit `UTC`).
- Assert on explicit `locale` and `timeZone` values, never on the machine's default, so snapshots stay deterministic.
