/**
 * Production readiness evaluation (issue #846).
 *
 * Pure functions: given observed state, return pass/warn/fail checks. Each
 * check links to the doc or config that owns it. The panel in
 * components/ReadinessChecklist.tsx collects the state and renders the result.
 * Keeping evaluation pure lets tests cover seeded environment permutations.
 */

export type CheckState = 'pass' | 'warn' | 'fail'

export interface Remediation {
  label: string
  href: string
}

export interface ReadinessCheck {
  id: ReadinessDimension
  label: string
  state: CheckState
  detail: string
  remediation: Remediation
}

export type ReadinessDimension =
  | 'env-valid'
  | 'security-headers'
  | 'csp'
  | 'sentry'
  | 'budgets'
  | 'storage'
  | 'backend-credentials'

/** Result of probing the app's own origin for response headers. */
export type HeaderProbe =
  | { probed: false }
  | { probed: true; ok: false; message: string }
  | { probed: true; ok: true; status: number; headers: Record<string, string> }

export interface ReadinessInputs {
  env: { valid: boolean; message?: string }
  headers: HeaderProbe
  sentryDsnConfigured: boolean
  /** 'pass' or 'fail' when a CI budget result is available, otherwise 'unknown'. */
  budgets: 'pass' | 'fail' | 'unknown'
  storage: { available: boolean }
  backend: { apiUrlConfigured: boolean; apiKeyStored: boolean }
}

const REPO_BLOB = 'https://github.com/Tx-wat/stellar-txwatch-web/blob/main/'

/** Links to the owning docs, config and CI definitions. Anchors must match headings (see tests). */
export const REMEDIATION = {
  env: {
    label: 'Environment variable checklist',
    href: `${REPO_BLOB}DEPLOYMENT.md#environment-variable-checklist`,
  },
  headers: { label: 'Security headers config', href: `${REPO_BLOB}next.config.mjs` },
  sentry: { label: 'Sentry setup in .env.example', href: `${REPO_BLOB}.env.example` },
  budgets: { label: 'CI bundle size budgets', href: `${REPO_BLOB}.github/workflows/ci.yml` },
  backend: {
    label: 'Connecting to the backend',
    href: `${REPO_BLOB}DEPLOYMENT.md#pointing-next_public_api_url-at-a-running-stellar-txwatch-core-instance`,
  },
  storage: { label: 'Browser storage notes', href: `${REPO_BLOB}docs/adr/0001-localstorage-first-storage.md` },
} as const satisfies Record<string, Remediation>

const SECURITY_HEADERS: Array<{ name: string; expected?: string }> = [
  { name: 'x-content-type-options', expected: 'nosniff' },
  { name: 'x-frame-options' },
  { name: 'referrer-policy' },
]

function evaluateHeaders(probe: HeaderProbe): ReadinessCheck {
  const base = { id: 'security-headers' as const, label: 'Security headers on the app origin', remediation: REMEDIATION.headers }
  if (!probe.probed) {
    return { ...base, state: 'warn', detail: 'Not checked yet.' }
  }
  if (!probe.ok) {
    return { ...base, state: 'warn', detail: `Could not probe the app origin: ${probe.message}` }
  }
  const present = SECURITY_HEADERS.filter(({ name, expected }) => {
    const value = probe.headers[name]
    if (value === undefined) return false
    return expected === undefined || value.toLowerCase() === expected
  })
  const missing = SECURITY_HEADERS.filter((h) => !present.includes(h)).map((h) => h.name)
  if (missing.length === 0) return { ...base, state: 'pass', detail: 'All required security headers are set.' }
  if (present.length === 0) {
    return { ...base, state: 'fail', detail: `Missing: ${missing.join(', ')}.` }
  }
  return { ...base, state: 'warn', detail: `Missing: ${missing.join(', ')}.` }
}

function evaluateCsp(probe: HeaderProbe): ReadinessCheck {
  const base = { id: 'csp' as const, label: 'Content Security Policy', remediation: REMEDIATION.headers }
  if (!probe.probed || !probe.ok) {
    return { ...base, state: 'warn', detail: 'Not verifiable until the app origin is probed.' }
  }
  if (probe.headers['content-security-policy'] !== undefined) {
    return { ...base, state: 'pass', detail: 'CSP is enforced.' }
  }
  if (probe.headers['content-security-policy-report-only'] !== undefined) {
    return { ...base, state: 'pass', detail: 'CSP is in report-only rollout.' }
  }
  return {
    ...base,
    state: 'warn',
    detail: 'No CSP header. Roll it out as Content-Security-Policy-Report-Only first.',
  }
}

/** Evaluates every readiness dimension from observed state. Order is stable. */
export function evaluateReadiness(inputs: ReadinessInputs): ReadinessCheck[] {
  const checks: ReadinessCheck[] = []

  checks.push({
    id: 'env-valid',
    label: 'Required environment variables are valid',
    state: inputs.env.valid ? 'pass' : 'fail',
    detail: inputs.env.valid ? 'All values pass validation.' : inputs.env.message ?? 'Validation failed.',
    remediation: REMEDIATION.env,
  })

  checks.push(evaluateHeaders(inputs.headers))
  checks.push(evaluateCsp(inputs.headers))

  checks.push({
    id: 'sentry',
    label: 'Error tracking (Sentry)',
    state: inputs.sentryDsnConfigured ? 'pass' : 'warn',
    detail: inputs.sentryDsnConfigured
      ? 'NEXT_PUBLIC_SENTRY_DSN is set.'
      : 'Not configured. Client errors are not reported.',
    remediation: REMEDIATION.sentry,
  })

  checks.push({
    id: 'budgets',
    label: 'Bundle size budgets',
    state: inputs.budgets === 'pass' ? 'pass' : inputs.budgets === 'fail' ? 'fail' : 'warn',
    detail:
      inputs.budgets === 'pass'
        ? 'Within the CI size budgets.'
        : inputs.budgets === 'fail'
          ? 'A CI size budget is exceeded.'
          : 'Not verifiable in the app. Check the latest CI run.',
    remediation: REMEDIATION.budgets,
  })

  checks.push({
    id: 'storage',
    label: 'Browser storage available',
    state: inputs.storage.available ? 'pass' : 'fail',
    detail: inputs.storage.available
      ? 'localStorage is readable and writable.'
      : 'localStorage is blocked, so contracts cannot be saved.',
    remediation: REMEDIATION.storage,
  })

  const { apiUrlConfigured, apiKeyStored } = inputs.backend
  let backendState: CheckState = 'pass'
  let backendDetail = 'Local mode: no backend configured.'
  if (apiUrlConfigured && apiKeyStored) {
    backendDetail = 'Backend URL and API key are set.'
  } else if (apiUrlConfigured) {
    backendState = 'warn'
    backendDetail = 'Backend URL is set but no API key is stored. Requests will be rejected.'
  }
  checks.push({
    id: 'backend-credentials',
    label: 'Backend URL and API key',
    state: backendState,
    detail: backendDetail,
    remediation: REMEDIATION.backend,
  })

  return checks
}

/** Summary counts for the panel header. */
export function summarizeReadiness(checks: ReadinessCheck[]): Record<CheckState, number> {
  return checks.reduce<Record<CheckState, number>>(
    (acc, check) => {
      acc[check.state] += 1
      return acc
    },
    { pass: 0, warn: 0, fail: 0 }
  )
}
