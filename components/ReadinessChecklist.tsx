'use client'

import { useCallback, useEffect, useState } from 'react'
import { isApiConfigured, probeAppHeaders } from '@/lib/api'
import { env } from '@/lib/env'
import { getApiKey } from '@/lib/storage'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import {
  evaluateReadiness,
  summarizeReadiness,
  type CheckState,
  type HeaderProbe,
  type ReadinessCheck,
} from '@/lib/readiness'

const BADGE: Record<CheckState, { label: string; className: string }> = {
  pass: { label: 'Pass', className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  warn: { label: 'Warn', className: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  fail: { label: 'Fail', className: 'bg-red-500/15 text-red-300 border-red-500/30' },
}

function storageAvailable(): boolean {
  try {
    window.localStorage.getItem(STORAGE_KEYS.SETTINGS)
    return true
  } catch {
    return false
  }
}

/**
 * Self-serve preflight panel for a deployment (issue #846). Every value comes
 * from observed state (validated env, stored credentials, a probe of this
 * origin's headers), so the panel cannot drift from what the app actually does.
 */
export default function ReadinessChecklist() {
  const [checks, setChecks] = useState<ReadinessCheck[] | null>(null)

  const run = useCallback(async () => {
    setChecks(null)
    const probe = await probeAppHeaders(window.location.href)
    const headers: HeaderProbe = probe.ok
      ? { probed: true, ok: true, status: probe.status, headers: probe.headers }
      : { probed: true, ok: false, message: probe.message }

    setChecks(
      evaluateReadiness({
        // lib/env validates on import, so a page that renders has valid env.
        env: { valid: true },
        headers,
        sentryDsnConfigured: env.NEXT_PUBLIC_SENTRY_DSN !== '',
        budgets: 'unknown',
        storage: { available: storageAvailable() },
        backend: { apiUrlConfigured: isApiConfigured(), apiKeyStored: !!getApiKey() },
      })
    )
  }, [])

  useEffect(() => {
    run()
  }, [run])

  const counts = checks ? summarizeReadiness(checks) : null

  return (
    <section
      aria-labelledby="readiness-heading"
      className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="readiness-heading" className="text-lg font-semibold text-zinc-100">
            Production Readiness
          </h2>
          <p className="text-sm text-zinc-500 mt-1">
            Checks this deployment against the production checklist. Each item links to the file that owns it.
          </p>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={checks === null}
          className="px-3 py-1.5 text-sm rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 transition-colors"
        >
          Re-run checks
        </button>
      </div>

      {checks === null || counts === null ? (
        <p className="text-sm text-zinc-500" role="status">Running checks…</p>
      ) : (
        <>
          <p className="text-sm text-zinc-400">
            {`${counts.pass} passing · ${counts.warn} warnings · ${counts.fail} failing`}
          </p>
          <ul className="divide-y divide-zinc-800">
            {checks.map((check) => (
              <li key={check.id} className="py-3 flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-100">{check.label}</p>
                  <p className="text-sm text-zinc-500">{check.detail}</p>
                  <a
                    href={check.remediation.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-indigo-400 hover:text-indigo-300 underline-offset-2 hover:underline"
                  >
                    {check.remediation.label}
                  </a>
                </div>
                <span
                  className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-medium ${BADGE[check.state].className}`}
                  aria-label={`${check.label}: ${BADGE[check.state].label}`}
                >
                  {BADGE[check.state].label}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
