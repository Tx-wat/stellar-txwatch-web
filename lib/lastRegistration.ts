import type { Network } from '@/types'
import { STORAGE_KEYS } from '@/lib/storageKeys'

/**
 * Non-secret attributes of the most recent successful registration, used to
 * prefill the add-contract form. Deliberately excludes labels, contract IDs,
 * rules, signers, webhook secrets and any webhook path, query or credentials.
 */
export interface LastRegistration {
  network: Network
  /** Scheme, host and port of the last webhook, e.g. https://api.example.com. */
  webhookOrigin: string | null
}

const KEY = STORAGE_KEYS.LAST_REGISTRATION
const NETWORKS: readonly Network[] = ['testnet', 'mainnet', 'futurenet']

/** Returns only the origin of an http(s) URL; null for anything else. */
export function sanitizeWebhookOrigin(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.origin
  } catch {
    return null
  }
}

export function readLastRegistration(): LastRegistration | null {
  if (typeof window === 'undefined') return null
  try {
    // eslint-disable-next-line no-restricted-properties -- TODO(ADR-0001): route last-registration persistence through storage helper
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LastRegistration> | null
    if (!parsed || typeof parsed !== 'object') return null
    if (!NETWORKS.includes(parsed.network as Network)) return null
    const webhookOrigin =
      typeof parsed.webhookOrigin === 'string' ? sanitizeWebhookOrigin(parsed.webhookOrigin) : null
    return { network: parsed.network as Network, webhookOrigin }
  } catch {
    return null
  }
}

/** Call after a successful save. Only the sanitized attributes are written. */
export function writeLastRegistration(network: Network, webhookUrl: string): void {
  if (typeof window === 'undefined') return
  const record: LastRegistration = {
    network,
    webhookOrigin: sanitizeWebhookOrigin(webhookUrl),
  }
  try {
    // eslint-disable-next-line no-restricted-properties -- TODO(ADR-0001): route last-registration persistence through storage helper
    window.localStorage.setItem(KEY, JSON.stringify(record))
  } catch {
    // quota exceeded — prefill is best-effort, skip silently
  }
}
