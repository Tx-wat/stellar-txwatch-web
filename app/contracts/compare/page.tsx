'use client'

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { WatchedContract, AlertPayload, AlertRuleType } from '@/types'
import { getContracts, getAlerts, getAllAlerts, onAlertsChange, onContractsChange } from '@/lib/storage'
import {
  selectSharedTimestamps,
  selectUniqueAlerts,
  selectAlertCountsByRuleType,
  selectLastAlertTimes,
  selectAlertsInRange,
  ALERT_RANGE_PRESET_LABELS,
  type AlertRangePreset,
} from '@/lib/alertSelectors'
import WebhookLog from '@/components/WebhookLog'
import NetworkBadge from '@/components/NetworkBadge'
import { truncateId } from '@/lib/stellar'
import EmptyState from '@/components/EmptyState'
import { ALERT_RULE_BADGE_LABELS, ALERT_RULE_BADGE_STYLES } from '@/components/AlertRuleBadge'

const PERIOD_PRESETS: Exclude<AlertRangePreset, 'all'>[] = ['24h', '7d', '30d']

function CompareViewContent() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const paramA = searchParams?.get('a') ?? ''
  const paramB = searchParams?.get('b') ?? ''

  const { data: contracts, state: contractsState } = useContractFeed()
  const [selectedA, setSelectedA] = useState<string>(paramA)
  const [selectedB, setSelectedB] = useState<string>(paramB)
  const [alertsA, setAlertsA] = useState<AlertPayload[]>([])
  const [alertsB, setAlertsB] = useState<AlertPayload[]>([])
  const [allAlerts, setAllAlerts] = useState<AlertPayload[]>([])
  const [syncScroll, setSyncScroll] = useState(true)
  const [exportDays, setExportDays] = useState<ComparePeriodDays>(DEFAULT_COMPARE_PERIOD_DAYS)
  const mounted = contractsState !== 'loading'

  const scrollRefA = useRef<HTMLDivElement>(null)
  const scrollRefB = useRef<HTMLDivElement>(null)
  const isSyncingScroll = useRef(false)

  useEffect(() => {
    document.title = 'Compare Contracts · TxWatch'
  }, [])

  // All alerts across every contract, used to default-prefill the two
  // most-recently-alerted contracts on a first visit with no URL params.
  useEffect(() => {
    const refreshAll = () => setAllAlerts(getAllAlerts())
    refreshAll()
    const unsubAlerts = onAlertsChange(refreshAll)
    return () => unsubAlerts()
  }, [])

  // Sync URL query params into local selection state
  useEffect(() => {
    if (paramA) setSelectedA(paramA)
    if (paramB) setSelectedB(paramB)
  }, [paramA, paramB])

  // Default-prefill empty selections (true first visit, no share-link params)
  // from the two most-recently-alerted contracts, keeping the URL in sync so
  // the resulting view stays shareable. An invalid/unknown id from a stale
  // share link is intentionally left alone here — it renders as a labelled
  // placeholder with a picker below rather than being silently replaced.
  useEffect(() => {
    if (!mounted || contracts.length === 0) return
    if (selectedA && selectedB) return

    const lastTimes = selectLastAlertTimes(allAlerts)
    const byRecency = [...contracts].sort(
      (a, b) => (lastTimes[b.contract_id] ?? 0) - (lastTimes[a.contract_id] ?? 0)
    )

    let nextA = selectedA
    let nextB = selectedB

    if (!nextA) {
      nextA = byRecency.find((c) => c.id !== nextB)?.id ?? byRecency[0]?.id ?? ''
    }
    if (!nextB) {
      nextB = byRecency.find((c) => c.id !== nextA)?.id ?? ''
    }

    if (nextA !== selectedA) setSelectedA(nextA)
    if (nextB !== selectedB) setSelectedB(nextB)
    if (nextA !== selectedA || nextB !== selectedB) updateUrlParams(nextA, nextB)
  }, [mounted, contracts, allAlerts, selectedA, selectedB])

  const contractA = useMemo(
    () => contracts.find((c: WatchedContract) => c.id === selectedA || c.contract_id === selectedA) ?? null,
    [contracts, selectedA]
  )

  const contractB = useMemo(
    () => contracts.find((c: WatchedContract) => c.id === selectedB || c.contract_id === selectedB) ?? null,
    [contracts, selectedB]
  )

  // A non-empty id that resolves to nothing is a stale/invalid share link,
  // distinct from "nothing chosen yet" (which the prefill effect handles).
  const invalidA = mounted && contracts.length > 0 && !!selectedA && !contractA
  const invalidB = mounted && contracts.length > 0 && !!selectedB && !contractB
  const identicalSelection = !!selectedA && !!selectedB && selectedA === selectedB

  // Load alerts for both contracts
  useEffect(() => {
    const loadAlertsForContract = (contract: WatchedContract | null, fallbackId: string): AlertPayload[] => {
      if (!contract && !fallbackId) return []
      const byId = contract ? getAlerts(contract.id) : []
      const byContractId = contract ? getAlerts(contract.contract_id) : getAlerts(fallbackId)
      return selectUniqueAlerts([...byId, ...byContractId])
    }

    const refresh = () => {
      setAlertsA(loadAlertsForContract(contractA, selectedA))
      setAlertsB(loadAlertsForContract(contractB, selectedB))
    }

    refresh()
    const unsubAlerts = onAlertsChange(refresh)
    return () => unsubAlerts()
  }, [contractA, contractB, selectedA, selectedB])

  // Compute shared timeline axis (descending order so newest timestamps are at the top)
  const sharedTimestamps = useMemo(() => {
    if (!contractA || !contractB) return undefined
    return selectSharedTimestamps(alertsA, alertsB)
  }, [contractA, contractB, alertsA, alertsB])

  // Rule-set differences, computed once and reused by both the aggregate
  // summary panel's counts and the detailed Rule Comparison lists below.
  const rulesOnlyInA = useMemo(() => {
    if (!contractA || !contractB) return []
    return contractA.rules.filter(
      (ra) => !contractB.rules.some((rb) => rb.type === ra.type && rb.function_name === ra.function_name)
    )
  }, [contractA, contractB])

  const rulesOnlyInB = useMemo(() => {
    if (!contractA || !contractB) return []
    return contractB.rules.filter(
      (rb) => !contractA.rules.some((ra) => ra.type === rb.type && ra.function_name === rb.function_name)
    )
  }, [contractA, contractB])

  // Per-rule-type alert counts for both contracts, with a delta column.
  const ruleTypeComparison = useMemo(() => {
    const countsA = selectAlertCountsByRuleType(alertsA)
    const countsB = selectAlertCountsByRuleType(alertsB)
    const types = Array.from(
      new Set([...Object.keys(countsA), ...Object.keys(countsB)])
    ) as AlertRuleType[]
    return types
      .map((type) => ({ type, countA: countsA[type] ?? 0, countB: countsB[type] ?? 0 }))
      .sort((a, b) => b.countA + b.countB - (a.countA + a.countB))
  }, [alertsA, alertsB])

  // Total alert counts per period preset, for both contracts.
  const periodTotals = useMemo(
    () =>
      PERIOD_PRESETS.map((preset) => ({
        preset,
        totalA: selectAlertsInRange(alertsA, preset).length,
        totalB: selectAlertsInRange(alertsB, preset).length,
      })),
    [alertsA, alertsB]
  )

  const distinctHashesA = useMemo(() => new Set(alertsA.map((a) => a.transaction_hash)).size, [alertsA])
  const distinctHashesB = useMemo(() => new Set(alertsB.map((a) => a.transaction_hash)).size, [alertsB])

  const updateUrlParams = (newA: string, newB: string) => {
    const params = new URLSearchParams()
    if (newA) params.set('a', newA)
    if (newB) params.set('b', newB)
    if (router?.replace) {
      router.replace(`/contracts/compare?${params.toString()}`)
    }
  }

  const handleSelectA = (id: string) => {
    setSelectedA(id)
    updateUrlParams(id, selectedB)
  }

  const handleSelectB = (id: string) => {
    setSelectedB(id)
    updateUrlParams(selectedA, id)
  }

  const exportComparison = (format: 'csv' | 'json') => {
    if (!contractA || !contractB) return
    const summary = buildComparisonSummary(
      { contract: contractA, alerts: alertsA },
      { contract: contractB, alerts: alertsB },
      exportDays
    )
    downloadComparison(summary, format)
  }

  const handleSwap = () => {
    const prevA = selectedA
    const prevB = selectedB
    setSelectedA(prevB)
    setSelectedB(prevA)
    updateUrlParams(prevB, prevA)
  }

  const handleScrollA = (e: React.UIEvent<HTMLDivElement>) => {
    if (!syncScroll || isSyncingScroll.current) return
    if (scrollRefB.current) {
      isSyncingScroll.current = true
      scrollRefB.current.scrollTop = e.currentTarget.scrollTop
      requestAnimationFrame(() => {
        isSyncingScroll.current = false
      })
    }
  }

  const handleScrollB = (e: React.UIEvent<HTMLDivElement>) => {
    if (!syncScroll || isSyncingScroll.current) return
    if (scrollRefA.current) {
      isSyncingScroll.current = true
      scrollRefA.current.scrollTop = e.currentTarget.scrollTop
      requestAnimationFrame(() => {
        isSyncingScroll.current = false
      })
    }
  }

  if (!mounted) return null

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-zinc-400 mb-1">
            <Link href="/contracts" className="hover:text-zinc-200 transition-colors">
              Contracts
            </Link>
            <span>/</span>
            <span className="text-zinc-200">Compare</span>
          </div>
          <h1 data-tour-compare-contracts className="text-2xl font-bold text-zinc-100">Compare Contracts</h1>
          <p className="text-sm text-zinc-500 mt-1">
            Side-by-side alert history aligned on a shared timeline axis
          </p>
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none bg-zinc-900 border border-zinc-800 px-3 py-2 rounded-lg">
            <input
              type="checkbox"
              checked={syncScroll}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSyncScroll(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-800 text-indigo-600 focus:ring-indigo-500"
            />
            Sync timeline scroll
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 bg-zinc-900 border border-zinc-800 px-3 py-2 rounded-lg">
            Period
            <select
              value={exportDays}
              onChange={(e) => setExportDays(Number(e.target.value) as ComparePeriodDays)}
              aria-label="Export period"
              className="bg-zinc-800 border border-zinc-700 rounded px-1.5 py-0.5 text-zinc-100"
            >
              {COMPARE_EXPORT_PERIODS_DAYS.map((d) => (
                <option key={d} value={d}>{d} days</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => exportComparison('csv')}
            disabled={!contractA || !contractB}
            className="px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 disabled:opacity-40 text-xs font-medium text-zinc-300 hover:text-zinc-100 transition-colors"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportComparison('json')}
            disabled={!contractA || !contractB}
            className="px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 disabled:opacity-40 text-xs font-medium text-zinc-300 hover:text-zinc-100 transition-colors"
          >
            Export JSON
          </button>
          <button
            type="button"
            onClick={handleSwap}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs font-medium text-zinc-300 hover:text-zinc-100 transition-colors"
          >
            Swap A / B
          </button>
        </div>
      </div>

      {/* Contract Selectors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Selector A */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="select-contract-a" className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Contract A
            </label>
            {contractA && <NetworkBadge network={contractA.network} />}
          </div>
          {invalidA && (
            <p
              className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded px-2 py-1.5"
              data-testid="invalid-contract-a"
            >
              This link points to a contract that no longer exists or was renamed. Choose another below.
            </p>
          )}
          <select
            id="select-contract-a"
            aria-label="Contract A"
            value={selectedA}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => handleSelectA(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">Select a contract...</option>
            {contracts.map((c: WatchedContract) => (
              <option key={c.id} value={c.id}>
                {c.label} ({truncateId(c.contract_id)})
              </option>
            ))}
          </select>
          {contractA && (
            <div className="flex items-center justify-between text-xs text-zinc-500 pt-1">
              <span className="font-mono">{truncateId(contractA.contract_id, 10)}</span>
              <Link
                href={`/contracts/${contractA.id}`}
                className="text-indigo-400 hover:text-indigo-300 transition-colors"
              >
                View details →
              </Link>
            </div>
          )}
        </div>

        {/* Selector B */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="select-contract-b" className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Contract B
            </label>
            {contractB && <NetworkBadge network={contractB.network} />}
          </div>
          {invalidB && (
            <p
              className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded px-2 py-1.5"
              data-testid="invalid-contract-b"
            >
              This link points to a contract that no longer exists or was renamed. Choose another below.
            </p>
          )}
          <select
            id="select-contract-b"
            aria-label="Contract B"
            value={selectedB}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => handleSelectB(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">Select a contract...</option>
            {contracts.map((c: WatchedContract) => (
              <option key={c.id} value={c.id}>
                {c.label} ({truncateId(c.contract_id)})
              </option>
            ))}
          </select>
          {contractB && (
            <div className="flex items-center justify-between text-xs text-zinc-500 pt-1">
              <span className="font-mono">{truncateId(contractB.contract_id, 10)}</span>
              <Link
                href={`/contracts/${contractB.id}`}
                className="text-indigo-400 hover:text-indigo-300 transition-colors"
              >
                View details →
              </Link>
            </div>
          )}
        </div>
      </div>

      {identicalSelection && (
        <p
          className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2"
          data-testid="identical-selection-hint"
        >
          Contract A and Contract B are the same — pick a different contract for B to see a meaningful comparison.
        </p>
      )}

      {/* Shared Timeline Summary */}
      {contractA && contractB && sharedTimestamps && (
        <div className="flex items-center justify-between bg-zinc-900/60 border border-zinc-800 rounded-lg px-4 py-2.5 text-xs text-zinc-400">
          <span>
            Shared timeline axis:{' '}
            <strong className="text-zinc-200">{sharedTimestamps.length}</strong> unique{' '}
            {sharedTimestamps.length === 1 ? 'timestamp' : 'timestamps'}
          </span>
          <span>
            {alertsA.length} alerts ({contractA.label}) vs {alertsB.length} alerts ({contractB.label})
          </span>
        </div>
      )}

      {/* Comparison Summary */}
      {contractA && contractB && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-5" data-testid="comparison-summary">
          <h2 className="text-lg font-semibold text-zinc-100">Comparison Summary</h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" data-testid="period-totals">
            {periodTotals.map(({ preset, totalA, totalB }) => (
              <div key={preset} className="bg-zinc-950/60 border border-zinc-800 rounded-lg p-3">
                <p className="text-xs text-zinc-500 mb-1">{ALERT_RANGE_PRESET_LABELS[preset]}</p>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-emerald-300">
                    {contractA.label}: <strong>{totalA}</strong>
                  </span>
                  <span className="text-indigo-300">
                    {contractB.label}: <strong>{totalB}</strong>
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">Alerts by rule type</p>
            {ruleTypeComparison.length === 0 ? (
              <p className="text-xs text-zinc-500">No alerts recorded for either contract yet.</p>
            ) : (
              <table className="w-full text-xs" data-testid="rule-type-comparison-table">
                <thead>
                  <tr className="text-zinc-500 text-left">
                    <th className="font-normal pb-2">Rule type</th>
                    <th className="font-normal pb-2 text-right">{contractA.label}</th>
                    <th className="font-normal pb-2 text-right">{contractB.label}</th>
                    <th className="font-normal pb-2 text-right">Delta</th>
                  </tr>
                </thead>
                <tbody>
                  {ruleTypeComparison.map(({ type, countA, countB }) => {
                    const delta = countA - countB
                    return (
                      <tr key={type} className="border-t border-zinc-800">
                        <td className="py-1.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded border ${ALERT_RULE_BADGE_STYLES[type]}`}
                          >
                            {ALERT_RULE_BADGE_LABELS[type]}
                          </span>
                        </td>
                        <td className="py-1.5 text-right text-zinc-200">{countA}</td>
                        <td className="py-1.5 text-right text-zinc-200">{countB}</td>
                        <td
                          className={`py-1.5 text-right font-medium ${
                            delta > 0 ? 'text-emerald-400' : delta < 0 ? 'text-indigo-400' : 'text-zinc-500'
                          }`}
                        >
                          {delta > 0 ? `+${delta}` : delta}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-zinc-400">
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-lg p-3">
              <p>Distinct transaction hashes</p>
              <p className="mt-1 text-zinc-200">
                {contractA.label}: <strong>{distinctHashesA}</strong> · {contractB.label}:{' '}
                <strong>{distinctHashesB}</strong>
              </p>
            </div>
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-lg p-3">
              <p>Rule-set differences</p>
              <p className="mt-1 text-zinc-200">
                {rulesOnlyInA.length} only in {contractA.label} · {rulesOnlyInB.length} only in {contractB.label}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Rule Diff */}
      {contractA && contractB && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
          <h2 className="text-lg font-semibold text-zinc-100">Rule Comparison</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" data-testid="rule-diff">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                {contractA.label} only
              </p>
              {rulesOnlyInA
                .map((rule, i) => (
                  <div
                    key={i}
                    className="text-xs font-mono bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 rounded px-2 py-1 mb-1"
                    data-testid="rule-only-a"
                  >
                    {rule.type}{rule.function_name ? ` (${rule.function_name})` : ''}
                  </div>
                ))}
              {rulesOnlyInA.length === 0 && (
                <p className="text-xs text-zinc-500">No unique rules</p>
              )}
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                {contractB.label} only
              </p>
              {rulesOnlyInB
                .map((rule, i) => (
                  <div
                    key={i}
                    className="text-xs font-mono bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 rounded px-2 py-1 mb-1"
                    data-testid="rule-only-b"
                  >
                    {rule.type}{rule.function_name ? ` (${rule.function_name})` : ''}
                  </div>
                ))}
              {rulesOnlyInB.length === 0 && (
                <p className="text-xs text-zinc-500">No unique rules</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Alert Count Chart */}
      {contractA && contractB && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4" data-testid="alert-count-chart">
          <h2 className="text-lg font-semibold text-zinc-100">Alert Count Comparison</h2>
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-xs text-zinc-400 w-36 truncate">{contractA.label}</span>
              <div className="flex-1 bg-zinc-800 rounded-full h-3 overflow-hidden">
                <div
                  className="bg-emerald-500 h-3 rounded-full transition-all"
                  style={{
                    width: `${alertsA.length + alertsB.length === 0 ? 0 : Math.round((alertsA.length / (alertsA.length + alertsB.length)) * 100)}%`,
                  }}
                  aria-label={`${contractA.label}: ${alertsA.length} alerts`}
                />
              </div>
              <span className="text-xs text-zinc-300 w-10 text-right">{alertsA.length}</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-zinc-400 w-36 truncate">{contractB.label}</span>
              <div className="flex-1 bg-zinc-800 rounded-full h-3 overflow-hidden">
                <div
                  className="bg-indigo-500 h-3 rounded-full transition-all"
                  style={{
                    width: `${alertsA.length + alertsB.length === 0 ? 0 : Math.round((alertsB.length / (alertsA.length + alertsB.length)) * 100)}%`,
                  }}
                  aria-label={`${contractB.label}: ${alertsB.length} alerts`}
                />
              </div>
              <span className="text-xs text-zinc-300 w-10 text-right">{alertsB.length}</span>
            </div>
          </div>
        </div>
      )}

      {/* Two-Column Alert History */}
      {!contractA && !contractB ? (
        <EmptyState
          title="Select two contracts to compare"
          description="Choose Contract A and Contract B above to view their alert histories aligned side by side."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" data-testid="compare-columns">
          {/* Column A */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h2 className="font-semibold text-zinc-100 truncate">
                {contractA ? contractA.label : 'No contract selected'}
              </h2>
              <span className="text-xs text-zinc-500">{alertsA.length} alerts</span>
            </div>
            {contractA ? (
              <WebhookLog
                alerts={alertsA}
                network={contractA.network}
                sharedTimestamps={sharedTimestamps}
                scrollContainerRef={scrollRefA}
                onScroll={handleScrollA}
              />
            ) : (
              <p className="text-sm text-zinc-500 py-8 text-center">
                Select Contract A to view its alert history.
              </p>
            )}
          </div>

          {/* Column B */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h2 className="font-semibold text-zinc-100 truncate">
                {contractB ? contractB.label : 'No contract selected'}
              </h2>
              <span className="text-xs text-zinc-500">{alertsB.length} alerts</span>
            </div>
            {contractB ? (
              <WebhookLog
                alerts={alertsB}
                network={contractB.network}
                sharedTimestamps={sharedTimestamps}
                scrollContainerRef={scrollRefB}
                onScroll={handleScrollB}
              />
            ) : (
              <p className="text-sm text-zinc-500 py-8 text-center">
                Select Contract B to view its alert history.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function CompareContractsPage() {
  return (
    <Suspense fallback={<div className="text-sm text-zinc-500">Loading comparison view...</div>}>
      <CompareViewContent />
    </Suspense>
  )
}
