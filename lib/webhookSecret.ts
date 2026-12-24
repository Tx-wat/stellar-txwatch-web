/**
 * Webhook secret helpers.
 *
 * A webhook secret can be stored in two forms:
 *   - plaintext: the HMAC key itself
 *   - env reference: `${VAR_NAME}`, resolved by core from the environment at
 *     runtime. Exports keep the reference verbatim so no resolved value leaks.
 *
 * The reference grammar matches core: an uppercase/underscore identifier wrapped
 * in `${` and `}`, with nothing else in the value.
 */

export type WebhookSecretMode = 'plaintext' | 'env'

/** Exact `${VAR}` grammar: letters, digits and underscores, not starting with a digit. */
export const ENV_REFERENCE_PATTERN = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/

/** Matches any value that looks like an attempted reference, used to catch near-misses. */
const LOOKS_LIKE_REFERENCE = /\$\{/

export function isEnvReference(value: string): boolean {
  return ENV_REFERENCE_PATTERN.test(value.trim())
}

/** Infer the mode a stored secret should open in. Empty values default to plaintext. */
export function detectSecretMode(value: string | undefined): WebhookSecretMode {
  return value && isEnvReference(value) ? 'env' : 'plaintext'
}

/**
 * Validate a secret for the given mode. Returns an error message, or null when valid.
 * An empty value is always valid: the secret is optional.
 */
export function validateWebhookSecret(value: string, mode: WebhookSecretMode): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  if (mode === 'env') {
    if (!ENV_REFERENCE_PATTERN.test(trimmed)) {
      return 'Use the form ${VAR_NAME}: letters, digits and underscores, starting with a letter or underscore.'
    }
    return null
  }

  // Plaintext mode: a value that contains `${` is almost certainly a mistyped reference.
  if (LOOKS_LIKE_REFERENCE.test(trimmed)) {
    return 'This looks like an environment reference. Switch to "Environment variable" mode to use it.'
  }
  return null
}

/** The warning shown whenever the stored form decides what an export contains. */
export const EXPORT_SECRET_WARNING_PLAINTEXT =
  'Plaintext secrets are included in exports. Share exports only with trusted people.'

export const EXPORT_SECRET_WARNING_ENV =
  'Environment references are exported as-is. The resolved secret is never written to the export.'
