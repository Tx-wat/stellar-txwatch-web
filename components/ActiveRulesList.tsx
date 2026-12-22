'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertRule } from '@/types'
import { formatRuleSummary, exportRulesToToml } from '@/lib/format'
import AlertRuleBadge from '@/components/AlertRuleBadge'
import {
  SNOOZE_DURATIONS_MS,
  cancelSnooze,
  formatSnoozeRemaining,
  getSnoozes,
  onSnoozesChange,
  ruleSnoozeKey,
  snoozeRule,
} from '@/lib/snoozeStore'

interface ActiveRulesListProps {
  rules: AlertRule[]
  /** When provided, enables per-rule snooze controls keyed by contract+rule identity. */
  contractId?: string
}

const DURATION_OPTIONS: { key: keyof typeof SNOOZE_DURATIONS_MS; label: string }[] = [
  { key: '15m', label: '15m' },
  { key: '1h', label: '1h' },
  { key: '4h', label: '4h' },
  { key: '24h', label: '24h' },
]

export default function ActiveRulesList({ rules, contractId }: ActiveRulesListProps) {
  const [showToml, setShowToml] = useState(false)
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [snoozeVersion, setSnoozeVersion] = useState(0)

  const snoozes = useMemo(() => {
    // snoozeVersion forces refresh when storage changes.
    void snoozeVersion
    return getSnoozes(now)
  }, [now, snoozeVersion])

  const snoozesByRule = useMemo(() => {
    const map = new Map<string, (typeof snoozes)[number]>()
    for (const s of snoozes) {
      if (!contractId || s.contractId === contractId) map.set(s.ruleKey, s)
    }
    return map
  }, [snoozes, contractId])

  useEffect(() => {
    return onSnoozesChange(() => setSnoozeVersion((v) => v + 1))
  }, [])

  // Tick only while there is an active snooze for this list, so countdowns stay accurate.
  useEffect(() => {
    if (!contractId) return
    const hasActive = rules.some((r) => snoozesByRule.has(ruleSnoozeKey(r)))
    if (!hasActive) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [contractId, rules, snoozesByRule])

  const toml = exportRulesToToml(rules)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(toml)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // clipboard API unavailable — fall back silently
    }
  }

  function handleSnooze(rule: AlertRule, durationKey: keyof typeof SNOOZE_DURATIONS_MS) {
    if (!contractId) return
    snoozeRule(contractId, rule, SNOOZE_DURATIONS_MS[durationKey], Date.now())
    setNow(Date.now())
    setSnoozeVersion((v) => v + 1)
  }

  function handleCancelSnooze(rule: AlertRule) {
    if (!contractId) return
    cancelSnooze(contractId, ruleSnoozeKey(rule))
    setNow(Date.now())
    setSnoozeVersion((v) => v + 1)
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-semibold text-zinc-100">Active Rules</h2>
        {rules.length > 0 && (
          <button
            type="button"
            onClick={() => setShowToml((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-zinc-400 bg-zinc-800 border border-zinc-700 hover:text-zinc-200 hover:border-zinc-600 transition-colors"
            aria-expanded={showToml}
            title="Export rules as TOML snippet"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            {showToml ? 'Hide TOML' : 'Export TOML'}
          </button>
        )}
      </div>

      {rules.length === 0 ? (
        <p className="text-sm text-zinc-500">No rules configured.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {rules.map((rule, i) => {
            const ruleKey = ruleSnoozeKey(rule)
            const activeSnooze = contractId ? snoozesByRule.get(ruleKey) : undefined
            const remaining = activeSnooze ? formatSnoozeRemaining(activeSnooze.until, now) : null
            return (
              <div
                key={i}
                className="flex flex-col gap-2 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 min-w-[220px]"
                data-testid="active-rule-row"
                data-rule-type={rule.type}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <AlertRuleBadge type={rule.type} asset={rule.asset} name={rule.name} functionName={rule.function_name} minCount={rule.min_count} />
                  {rule.name && (
                    <span className="text-xs font-medium text-zinc-200">{rule.name}</span>
                  )}
                  {formatRuleSummary(rule) && (
                    <span className="text-xs font-mono text-zinc-400">{formatRuleSummary(rule)}</span>
                  )}
                </div>

                {contractId && (
                  <div className="flex items-center gap-2 flex-wrap">
                    {activeSnooze ? (
                      <>
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 text-[11px] text-amber-300"
                          data-testid="snooze-countdown"
                        >
                          Snoozed · {remaining}
                        </span>
                        <span className="sr-only" aria-live="polite">
                          {`Snooze active for ${rule.name || rule.type}. ${remaining} remaining.`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCancelSnooze(rule)}
                          className="text-[11px] text-zinc-400 hover:text-zinc-100 underline underline-offset-2"
                          aria-label={`Cancel snooze for ${rule.name || rule.type}`}
                        >
                          Cancel snooze
                        </button>
                      </>
                    ) : (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] text-zinc-500">Snooze:</span>
                        {DURATION_OPTIONS.map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => handleSnooze(rule, opt.key)}
                            className="px-1.5 py-0.5 rounded text-[11px] text-zinc-400 bg-zinc-800 border border-zinc-700 hover:text-zinc-200 hover:border-zinc-500 transition-colors"
                            aria-label={`Snooze ${rule.name || rule.type} for ${opt.label}`}
                            data-testid={`snooze-${opt.key}`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {showToml && rules.length > 0 && (
        <div className="mt-4 rounded-lg border border-zinc-700 bg-zinc-900 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-700 bg-zinc-800/50">
            <span className="text-xs font-medium text-zinc-400">TOML snippet</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
              title="Copy to clipboard"
            >
              {copied ? (
                <>
                  <svg className="w-3.5 h-3.5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="text-emerald-400">Copied!</span>
                </>
              ) : (
                <>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  Copy
                </>
              )}
            </button>
          </div>
          <pre className="p-3 text-xs font-mono text-zinc-300 overflow-x-auto whitespace-pre">{toml}</pre>
        </div>
      )}
    </div>
  )
}
