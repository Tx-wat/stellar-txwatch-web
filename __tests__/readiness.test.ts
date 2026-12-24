/**
 * Production readiness evaluation (issue #846). Covers seeded environment
 * permutations and checks that every remediation link resolves to a file and,
 * where present, to a heading that exists in that file.
 */
import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  evaluateReadiness,
  REMEDIATION,
  summarizeReadiness,
  type HeaderProbe,
  type ReadinessInputs,
} from '@/lib/readiness'

const ROOT = path.resolve(__dirname, '..')

const SECURE_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'content-security-policy': "default-src 'self'",
}

const healthy: ReadinessInputs = {
  env: { valid: true },
  headers: { probed: true, ok: true, status: 200, headers: SECURE_HEADERS },
  sentryDsnConfigured: true,
  budgets: 'pass',
  storage: { available: true },
  backend: { apiUrlConfigured: true, apiKeyStored: true },
}

function stateOf(inputs: ReadinessInputs, id: string) {
  return evaluateReadiness(inputs).find((c) => c.id === id)?.state
}

describe('evaluateReadiness: seeded permutations', () => {
  it('passes every check for a fully configured deployment', () => {
    const checks = evaluateReadiness(healthy)
    expect(checks.filter((c) => c.state !== 'pass').map((c) => c.id)).toEqual([])
  })

  it('fails env validation with the validation message', () => {
    const checks = evaluateReadiness({ ...healthy, env: { valid: false, message: 'bad URL' } })
    const env = checks.find((c) => c.id === 'env-valid')
    expect(env?.state).toBe('fail')
    expect(env?.detail).toBe('bad URL')
  })

  it('warns on security headers when the origin probe was not run', () => {
    expect(stateOf({ ...healthy, headers: { probed: false } }, 'security-headers')).toBe('warn')
  })

  it('warns on security headers when the origin probe errored', () => {
    const headers: HeaderProbe = { probed: true, ok: false, message: 'offline' }
    expect(stateOf({ ...healthy, headers }, 'security-headers')).toBe('warn')
  })

  it('fails security headers when none are present', () => {
    const headers: HeaderProbe = { probed: true, ok: true, status: 200, headers: {} }
    expect(stateOf({ ...healthy, headers }, 'security-headers')).toBe('fail')
  })

  it('warns on security headers when only some are present', () => {
    const headers: HeaderProbe = {
      probed: true,
      ok: true,
      status: 200,
      headers: { 'x-frame-options': 'DENY' },
    }
    expect(stateOf({ ...healthy, headers }, 'security-headers')).toBe('warn')
  })

  it('treats a wrong X-Content-Type-Options value as missing', () => {
    const headers: HeaderProbe = {
      probed: true,
      ok: true,
      status: 200,
      headers: { ...SECURE_HEADERS, 'x-content-type-options': 'sniff' },
    }
    const check = evaluateReadiness({ ...healthy, headers }).find((c) => c.id === 'security-headers')
    expect(check?.state).toBe('warn')
    expect(check?.detail).toContain('x-content-type-options')
  })

  it('passes CSP when report-only rollout is active', () => {
    const headers: HeaderProbe = {
      probed: true,
      ok: true,
      status: 200,
      headers: { ...SECURE_HEADERS, 'content-security-policy': undefined as unknown as string, 'content-security-policy-report-only': "default-src 'self'" },
    }
    expect(stateOf({ ...healthy, headers }, 'csp')).toBe('pass')
  })

  it('warns on CSP when no policy header is present', () => {
    const { 'content-security-policy': _omit, ...withoutCsp } = SECURE_HEADERS
    void _omit
    const headers: HeaderProbe = { probed: true, ok: true, status: 200, headers: withoutCsp }
    expect(stateOf({ ...healthy, headers }, 'csp')).toBe('warn')
  })

  it('warns when Sentry is not configured', () => {
    expect(stateOf({ ...healthy, sentryDsnConfigured: false }, 'sentry')).toBe('warn')
  })

  it('reports budget outcomes: pass, fail, and unknown as a warning', () => {
    expect(stateOf({ ...healthy, budgets: 'pass' }, 'budgets')).toBe('pass')
    expect(stateOf({ ...healthy, budgets: 'fail' }, 'budgets')).toBe('fail')
    expect(stateOf({ ...healthy, budgets: 'unknown' }, 'budgets')).toBe('warn')
  })

  it('fails when browser storage is unavailable', () => {
    expect(stateOf({ ...healthy, storage: { available: false } }, 'storage')).toBe('fail')
  })

  it('warns when a backend URL is set without an API key', () => {
    expect(
      stateOf({ ...healthy, backend: { apiUrlConfigured: true, apiKeyStored: false } }, 'backend-credentials')
    ).toBe('warn')
  })

  it('passes local mode with no backend configured', () => {
    expect(
      stateOf({ ...healthy, backend: { apiUrlConfigured: false, apiKeyStored: false } }, 'backend-credentials')
    ).toBe('pass')
  })

  it('returns one check per dimension with unique ids', () => {
    const ids = evaluateReadiness(healthy).map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toHaveLength(7)
  })

  it('summarises counts by state', () => {
    const counts = summarizeReadiness(
      evaluateReadiness({ ...healthy, sentryDsnConfigured: false, storage: { available: false } })
    )
    expect(counts).toEqual({ pass: 5, warn: 1, fail: 1 })
  })
})

describe('remediation links', () => {
  function headingSlugs(file: string): Set<string> {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8')
    return new Set(
      text
        .split('\n')
        .filter((line) => /^#{1,6}\s/.test(line))
        .map((line) =>
          line
            .replace(/^#+\s*/, '')
            .replace(/`/g, '')
            .trim()
            .toLowerCase()
            .replace(/[^\w\- ]/g, '')
            .replace(/ /g, '-')
        )
    )
  }

  it.each(Object.entries(REMEDIATION))('%s points at a file or heading that exists', (_, remediation) => {
    const prefix = 'https://github.com/Tx-wat/stellar-txwatch-web/blob/main/'
    expect(remediation.href.startsWith(prefix)).toBe(true)
    const [file, anchor] = remediation.href.slice(prefix.length).split('#')
    expect(fs.existsSync(path.join(ROOT, file)), file).toBe(true)
    if (anchor) {
      expect(headingSlugs(file).has(anchor), `${file}#${anchor}`).toBe(true)
    }
  })

  it('every check carries a remediation link', () => {
    for (const check of evaluateReadiness(healthy)) {
      expect(check.remediation.href, check.id).toMatch(/^https:\/\//)
      expect(check.remediation.label.trim(), check.id).not.toBe('')
    }
  })
})
