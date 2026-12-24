import { MAX_WEBHOOK_TEST_OUTCOMES } from '@/lib/constants'
import { STORAGE_KEYS } from '@/lib/storageKeys'

/**
 * One finished webhook test run. Holds no webhook URL and no secrets: the
 * response body is the already-capped preview from sendTestWebhook.
 */
export interface WebhookTestOutcome {
  /** Unix ms when the test finished. */
  at: number
  ok: boolean
  /** HTTP status, or null when no response arrived (timeout, network error). */
  status: number | null
  latencyMs: number | null
  bodyPreview: string
  /** Failure message for runs that produced no HTTP response. */
  error?: string
}

type HistoryByContract = Record<string, WebhookTestOutcome[]>

const KEY = STORAGE_KEYS.WEBHOOK_TEST_HISTORY
const REDACTED = '[REDACTED]'

/** Newest first, capped to `max` entries. */
export function capOutcomes(
  outcomes: WebhookTestOutcome[],
  max: number = MAX_WEBHOOK_TEST_OUTCOMES
): WebhookTestOutcome[] {
  return [...outcomes].sort((a, b) => b.at - a.at).slice(0, max)
}

function readAll(): HistoryByContract {
  if (typeof window === 'undefined') return {}
  try {
    // eslint-disable-next-line no-restricted-properties -- TODO(ADR-0001): route webhook test history persistence through storage helper
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return parsed as HistoryByContract
  } catch {
    return {}
  }
}

function writeAll(all: HistoryByContract): void {
  if (typeof window === 'undefined') return
  try {
    // eslint-disable-next-line no-restricted-properties -- TODO(ADR-0001): route webhook test history persistence through storage helper
    window.localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // quota exceeded — history is best-effort, skip silently
  }
}

/** Retained outcomes for one contract, newest first. */
export function getWebhookTestHistory(contractId: string): WebhookTestOutcome[] {
  return capOutcomes(readAll()[contractId] ?? [])
}

/** Stores a new outcome, pruning to the cap. Returns the retained list. */
export function recordWebhookTestOutcome(
  contractId: string,
  outcome: WebhookTestOutcome
): WebhookTestOutcome[] {
  const all = readAll()
  const next = capOutcomes([outcome, ...(all[contractId] ?? [])])
  all[contractId] = next
  writeAll(all)
  return next
}

/**
 * Maintenance pass: caps every stored list and drops history for contracts
 * that no longer exist. Pass the ids of the contracts still registered.
 */
export function pruneWebhookTestHistory(liveContractIds: string[]): void {
  const live = new Set(liveContractIds)
  const all = readAll()
  let changed = false
  for (const id of Object.keys(all)) {
    if (!live.has(id)) {
      delete all[id]
      changed = true
      continue
    }
    const capped = capOutcomes(all[id] ?? [])
    if (capped.length !== (all[id] ?? []).length) changed = true
    all[id] = capped
  }
  if (changed) writeAll(all)
}

/**
 * Masks anything in response text that could carry a credential: Stellar
 * secret seeds, bearer tokens, and secret-looking key/value pairs.
 */
export function maskSecrets(text: string): string {
  return text
    .replace(/\bS[A-Z2-7]{55}\b/g, REDACTED)
    .replace(/(bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, `$1${REDACTED}`)
    .replace(
      /((?:api[_-]?key|token|secret|password|authorization|signature)["']?\s*[:=]\s*["']?)[^\s"',;&}]+/gi,
      `$1${REDACTED}`
    )
}

/**
 * JSON for the "copy raw" action. Every free-text field is masked, so the
 * copied payload is safe to paste into a bug report.
 */
export function outcomesToCopyPayload(outcomes: WebhookTestOutcome[]): string {
  const masked = outcomes.map((o) => ({
    ...o,
    bodyPreview: maskSecrets(o.bodyPreview),
    ...(o.error !== undefined ? { error: maskSecrets(o.error) } : {}),
  }))
  return JSON.stringify(masked, null, 2)
}
