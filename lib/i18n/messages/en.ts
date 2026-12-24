import { alerts } from './alerts'
import { common } from './common'
import { contracts } from './contracts'
import { settings } from './settings'

/**
 * Source-of-truth English dictionary. Every other locale is a partial overlay
 * on this object: a missing key falls back to the English string.
 */
export const en = {
  ...common,
  ...settings,
  ...alerts,
  ...contracts,
} as const
