'use client'

import { useState, useEffect, useRef, type ChangeEvent } from 'react'
import { AlertRule, AlertRuleType, Network } from '@/types'
import { formatRuleSummary } from '@/lib/format'
import { parseRulesToml } from '@/lib/tomlRules'
import { HORIZON_URLS } from '@/lib/stellar'
import AlertRuleBadge from './AlertRuleBadge'
import RuleDocsDrawer from './RuleDocsDrawer'
import { fetchContractFunctions } from '@/lib/api'
import {
  getRuleTemplates,
  saveRuleTemplate,
  deleteRuleTemplate,
  onRuleTemplatesChange,
} from '@/lib/ruleTemplates'
import type { RuleTemplate } from '@/types'
import { RULE_EDITOR_REGISTRY, RULE_TYPE_ORDER } from './rules/registry'

const ALERT_RULES_DOC_URL = 'https://github.com/Tx-wat/stellar-txwatch-web/wiki/alert-rules'

/** Rules beyond this count may cause core-engine evaluation slowdowns. */
const RULE_COUNT_WARNING_THRESHOLD = 20

/** Max length enforced for a saved rule template's name (mirrors RuleTemplateSchema). */
const MAX_TEMPLATE_NAME_LENGTH = 50

/** Wrappable rule types for the TimeWindow wrap_rule selector. */
const WRAP_RULE_OPTIONS: AlertRuleType[] = [
  'AnyTransaction',
  'LargeTransfer',
  'FunctionCalled',
  'AdminFunctionCalled',
  'TransactionFailed',
  'SorobanInvocation',
  'InsufficientFunds',
  'SourceAccountMatch',
]

const G_ADDRESS_REGEX = /^G[A-Z2-7]{55}$/
const SAC_CONTRACT_ID_REGEX = /^C[A-Z2-7]{55}$/

// Minimal Horizon shapes used by the rule dry-run.
interface HorizonOperation {
  type: string
  amount?: string
  to?: string
  from?: string
  funder?: string
  into?: string
  function_name?: string
}

interface HorizonTransaction {
  hash: string
  successful: boolean
  created_at: string
  source_account: string
  ledger?: number
  _links?: { operations?: { href: string } }
}

/** Returns true if the rule would have fired for this transaction. */
function evaluateRule(rule: AlertRule, tx: HorizonTransaction, ops: HorizonOperation[]): boolean {
  switch (rule.type) {
    case 'AnyTransaction':
      return true
    case 'TransactionFailed':
      return !tx.successful
    case 'LargeTransfer': {
      const threshold = rule.asset ? rule.threshold ?? 0 : rule.threshold_xlm ?? 0
      return ops.some((op) => {
        if (op.type !== 'payment') return false
        return parseFloat(op.amount ?? '0') >= threshold
      })
    }
    case 'FunctionCalled': {
      const target = rule.function_name?.toLowerCase()
      return !!target && ops.some((op) => op.function_name?.toLowerCase() === target)
    }
    case 'FunctionCallCount': {
      if (!rule.function_name) return false
      const count = ops.filter((op) => op.function_name === rule.function_name).length
      return count >= (rule.min_count ?? 1)
    }
    case 'AdminFunctionCalled': {
      const names = (rule.function_names ?? []).map((name) => name.toLowerCase())
      if (names.length === 0) return false
      return ops.some((op) => {
        const fn = op.function_name?.toLowerCase()
        return !!fn && names.includes(fn)
      })
    }
    case 'LedgerSequenceRange': {
      if (rule.ledger_from === undefined || rule.ledger_to === undefined || tx.ledger === undefined) {
        return false
      }
      return tx.ledger >= rule.ledger_from && tx.ledger <= rule.ledger_to
    }
    default:
      return false
  }
}

interface DryRunResult {
  total: number
  matched: number
  matchedHashes: string[]
}

interface RuleBuilderProps {
  rules: AlertRule[]
  onChange: (rules: AlertRule[]) => void
  /** Optional callback fired whenever a rule is added, updated, or removed.
   *  Intended as an analytics hook point — no behavior depends on it. */
  onRulesChanged?: (rules: AlertRule[], action: 'add' | 'update' | 'remove') => void
  /** Exported function names parsed from the contract spec. When null/empty,
   *  function name inputs fall back to plain free text. */
  exportedFunctions?: string[] | null
  /** Contract ID whose Soroban spec should be fetched for function-name
   *  autocomplete. Shared across the FunctionCalled and AdminFunctionCalled
   *  inputs. When omitted, those inputs fall back to plain free text. */
  contractId?: string
  network?: Network
}

const emptyRule = (): AlertRule => ({ type: 'AnyTransaction' })

/** Fetches the number of decimals for a token contract via its `decimals()` function.
 *  Returns null when the value cannot be determined. */
async function fetchTokenDecimals(asset: string): Promise<number | null> {
  try {
    const res = await fetch(`/api/token-decimals?asset=${encodeURIComponent(asset)}`)
    if (!res.ok) return null
    const data = await res.json()
    const decimals = Number(data?.decimals)
    return Number.isInteger(decimals) && decimals >= 0 ? decimals : null
  } catch {
    return null
  }
}

/** True when `type` is a rule type this builder knows how to render/edit. */
function isKnownRuleType(type: string): type is AlertRuleType {
  return Object.prototype.hasOwnProperty.call(RULE_EDITOR_REGISTRY, type)
}

export default function RuleBuilder({
  rules,
  onChange,
  onRulesChanged,
  exportedFunctions,
  contractId,
  network = 'testnet',
}: RuleBuilderProps) {
  const [draft, setDraft] = useState<AlertRule>(emptyRule())
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [templates, setTemplates] = useState<RuleTemplate[]>([])
  const [showTemplateModal, setShowTemplateModal] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)

  // Token decimals state for LargeTransfer asset field
  const [tokenDecimals, setTokenDecimals] = useState<number | null>(null)
  const [decimalsLoading, setDecimalsLoading] = useState(false)
  const [decimalsError, setDecimalsError] = useState<string | null>(null)

  useEffect(() => {
    const refresh = () => setTemplates(getRuleTemplates())
    refresh()
    return onRuleTemplatesChange(refresh)
  }, [])

  // Shared contract-function autocomplete for FunctionCalled and
  // AdminFunctionCalled inputs (issue #626). Cached per contract_id inside
  // fetchContractFunctions, so switching rule type doesn't re-fetch.
  const [specFunctions, setSpecFunctions] = useState<string[]>([])
  const [specLoading, setSpecLoading] = useState(false)

  useEffect(() => {
    if (!contractId) {
      setSpecFunctions([])
      return
    }
    let cancelled = false
    setSpecLoading(true)
    fetchContractFunctions(contractId, network)
      .then((names) => {
        if (!cancelled) setSpecFunctions(names)
      })
      .finally(() => {
        if (!cancelled) setSpecLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [contractId, network])

  const hasSpec = specFunctions.length > 0
  const specFunctionSet = new Set(specFunctions)
  const datalistId = 'rule-builder-function-names'

  function unknownFunctionNames(): string[] {
    if (!hasSpec) return []
    if (draft.type === 'FunctionCalled' || draft.type === 'FunctionCallCount') {
      const name = draft.function_name?.trim()
      return name && !specFunctionSet.has(name) ? [name] : []
    }
    if (draft.type === 'AdminFunctionCalled') {
      return (draft.function_names ?? []).filter((name) => name && !specFunctionSet.has(name))
    }
    return []
  }

  const unknownNames = unknownFunctionNames()
  const specWarning =
    unknownNames.length > 0
      ? `Function not found in contract spec — rule may never fire: ${unknownNames.join(', ')}`
      : null

  // Dry-run state
  const [dryRunStatus, setDryRunStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle')
  const [dryRunResult, setDryRunResult] = useState<DryRunResult | null>(null)
  const [dryRunError, setDryRunError] = useState<string | null>(null)

  function updateDraft(patch: Partial<AlertRule>) {
    setDraft((prev) => ({ ...prev, ...patch }))
    setError(null)
    setWarning(null)
  }

  function handleTypeChange(type: AlertRuleType) {
    setDraft({ type, name: draft.name })
    setError(null)
    setWarning(null)
    setTokenDecimals(null)
    setDecimalsError(null)
    setDecimalsLoading(false)
    setDryRunStatus('idle')
    setDryRunResult(null)
    setDryRunError(null)
  }

  async function handleAssetChange(asset: string) {
    const trimmed = asset.trim()
    updateDraft({ asset: trimmed || undefined })
    setTokenDecimals(null)
    setDecimalsError(null)
    if (!trimmed) {
      setDecimalsLoading(false)
      return
    }
    if (!SAC_CONTRACT_ID_REGEX.test(trimmed)) {
      setDecimalsError('Enter a valid token contract ID (starts with C, 56 characters)')
      setDecimalsLoading(false)
      return
    }
    setDecimalsLoading(true)
    const decimals = await fetchTokenDecimals(trimmed)
    setDraft((prev) => {
      if (prev.asset !== trimmed) return prev
      setDecimalsLoading(false)
      if (decimals === null) {
        setDecimalsError('Could not fetch token decimals for this contract')
        setTokenDecimals(null)
      } else {
        setDecimalsError(null)
        setTokenDecimals(decimals)
      }
      return prev
    })
  }

  function isDuplicateLabel(newRule: AlertRule): boolean {
    return rules.some((rule) => {
      if (newRule.type !== rule.type) return false
      if (newRule.type === 'LargeTransfer') {
        return (
          (newRule.asset ?? null) === (rule.asset ?? null) &&
          (newRule.asset ? newRule.threshold : newRule.threshold_xlm) ===
            (rule.asset ? rule.threshold : rule.threshold_xlm)
        )
      }
      if (newRule.type === 'FunctionCalled') return newRule.function_name === rule.function_name
      if (newRule.type === 'FunctionCallCount') {
        return newRule.function_name === rule.function_name && newRule.min_count === rule.min_count
      }
      if (newRule.type === 'AdminFunctionCalled') {
        const newNames = (newRule.function_names ?? []).slice().sort().join(',')
        const existingNames = (rule.function_names ?? []).slice().sort().join(',')
        return newNames === existingNames
      }
      if (newRule.type === 'HighFee') return newRule.threshold_stroops === rule.threshold_stroops
      if (newRule.type === 'SourceAccountMatch') {
        return newRule.source_account === rule.source_account
      }
      if (newRule.type === 'MultiSigThreshold') return newRule.min_signers === rule.min_signers
      if (newRule.type === 'TimeWindow') {
        return (
          (newRule.hours_utc ?? []).slice().sort().join(',') ===
            (rule.hours_utc ?? []).slice().sort().join(',') &&
          (newRule.weekdays ?? []).slice().sort().join(',') ===
            (rule.weekdays ?? []).slice().sort().join(',') &&
          newRule.wrap_rule === rule.wrap_rule
        )
      }
      if (newRule.type === 'LedgerSequenceRange') {
        return newRule.ledger_from === rule.ledger_from && newRule.ledger_to === rule.ledger_to
      }
      return true // AnyTransaction, TransactionFailed, SorobanInvocation, InsufficientFunds
    })
  }

  function isValidFunctionName(name: string): boolean {
    return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)
  }

  /** Validate the current draft; sets an error message and returns false when invalid. */
  function validateDraft(): boolean {
    if (draft.name && draft.name.length > 60) {
      setError('Rule name must be 60 characters or fewer')
      return false
    }
    if (draft.type === 'LargeTransfer') {
      if (draft.asset) {
        if (!SAC_CONTRACT_ID_REGEX.test(draft.asset)) {
          setError('Enter a valid token contract ID (starts with C, 56 characters)')
          return false
        }
        if (decimalsError) {
          setError(decimalsError)
          return false
        }
        if (draft.threshold === undefined || draft.threshold === null || isNaN(draft.threshold)) {
          setError('Enter a valid token threshold')
          return false
        }
        if (draft.threshold <= 0) {
          setError('Threshold must be greater than 0')
          return false
        }
      } else {
        if (
          draft.threshold_xlm === undefined ||
          draft.threshold_xlm === null ||
          isNaN(draft.threshold_xlm)
        ) {
          setError('Enter a valid XLM threshold')
          return false
        }
        if (draft.threshold_xlm <= 0) {
          setError('Threshold must be greater than 0')
          return false
        }
      }
    }
    if (draft.type === 'HighFee') {
      const stroops = draft.threshold_stroops
      if (stroops === undefined || stroops === null || isNaN(stroops)) {
        setError('Enter a valid stroops threshold')
        return false
      }
      if (stroops <= 0 || !Number.isInteger(stroops)) {
        setError('Stroops threshold must be a whole number greater than 0')
        return false
      }
    }
    if (draft.type === 'FunctionCalled') {
      if (!draft.function_name?.trim()) {
        setError('Enter a function name')
        return false
      }
      if (!isValidFunctionName(draft.function_name.trim())) {
        setError(
          'Function name must start with a letter or underscore, contain only alphanumeric characters and underscores'
        )
        return false
      }
    }
    if (draft.type === 'FunctionCallCount') {
      if (!draft.function_name?.trim()) {
        setError('Enter a function name')
        return false
      }
      if (!isValidFunctionName(draft.function_name.trim())) {
        setError(
          'Function name must start with a letter or underscore, contain only alphanumeric characters and underscores'
        )
        return false
      }
      const minCount = draft.min_count
      if (minCount === undefined || minCount === null || isNaN(minCount)) {
        setError('Enter a valid call count')
        return false
      }
      if (minCount < 1 || !Number.isInteger(minCount)) {
        setError('Minimum call count must be at least 1')
        return false
      }
    }
    if (draft.type === 'AdminFunctionCalled') {
      if (!draft.function_names?.length) {
        setError('Enter at least one function name')
        return false
      }
    }
    if (draft.type === 'SourceAccountMatch') {
      if (!draft.source_account?.trim()) {
        setError('Enter a source account address')
        return false
      }
      if (!G_ADDRESS_REGEX.test(draft.source_account.trim())) {
        setError('Enter a valid Stellar G-address (starts with G, 56 characters)')
        return false
      }
    }
    if (draft.type === 'MultiSigThreshold') {
      const minSigners = draft.min_signers
      if (minSigners === undefined || minSigners === null || isNaN(minSigners)) {
        setError('Enter a valid signer count')
        return false
      }
      if (minSigners < 1 || !Number.isInteger(minSigners)) {
        setError('Minimum signers must be at least 1')
        return false
      }
    }
    if (draft.type === 'TimeWindow') {
      if (!draft.hours_utc?.length && !draft.weekdays?.length) {
        setError('Enter at least one UTC hour or weekday')
        return false
      }
    }
    if (draft.type === 'LedgerSequenceRange') {
      const { ledger_from, ledger_to } = draft
      if (ledger_from === undefined || ledger_from === null || isNaN(ledger_from)) {
        setError('Enter a valid "from" ledger sequence')
        return false
      }
      if (ledger_to === undefined || ledger_to === null || isNaN(ledger_to)) {
        setError('Enter a valid "to" ledger sequence')
        return false
      }
      if (ledger_from < 0 || ledger_to < 0) {
        setError('Ledger sequence numbers must be 0 or greater')
        return false
      }
      if (ledger_from > ledger_to) {
        setError('"From" ledger must be less than or equal to "to" ledger')
        return false
      }
    }
    return true
  }

  function addRule() {
    if (!validateDraft()) return
    if (draft.type === 'AdminFunctionCalled') {
      setDraft((prev) => ({ ...prev, function_names: [...(prev.function_names ?? [])].sort() }))
    }
    const newRule = {
      ...draft,
      ...(draft.type === 'AdminFunctionCalled'
        ? { function_names: [...(draft.function_names ?? [])].sort() }
        : {}),
    }
    if (editingIndex !== null) {
      const updated = [...rules]
      updated[editingIndex] = newRule
      onChange(updated)
      onRulesChanged?.(updated, 'update')
      setEditingIndex(null)
    } else {
      if (isDuplicateLabel(newRule)) {
        setWarning('This rule already exists')
        return
      }
      const updated = [...rules, newRule]
      onChange(updated)
      onRulesChanged?.(updated, 'add')
    }
    setDraft(emptyRule())
    setError(null)
    setWarning(null)
    setTokenDecimals(null)
    setDecimalsError(null)
    setDecimalsLoading(false)
  }

  function startEdit(index: number) {
    const rule = rules[index]
    setDraft(rule)
    setEditingIndex(index)
    setError(null)
    setWarning(null)
    setTokenDecimals(null)
    setDecimalsError(null)
    setDecimalsLoading(false)
    if (rule.type === 'LargeTransfer' && rule.asset) {
      setDecimalsLoading(true)
      fetchTokenDecimals(rule.asset).then((decimals) => {
        setDraft((prev) => {
          if (prev.asset !== rule.asset) return prev
          setDecimalsLoading(false)
          if (decimals === null) {
            setDecimalsError('Could not fetch token decimals for this contract')
            setTokenDecimals(null)
          } else {
            setDecimalsError(null)
            setTokenDecimals(decimals)
          }
          return prev
        })
      })
    }
  }

  function cancelEdit() {
    setDraft(emptyRule())
    setEditingIndex(null)
    setError(null)
    setWarning(null)
    setTokenDecimals(null)
    setDecimalsError(null)
    setDecimalsLoading(false)
  }

  function removeRule(index: number) {
    const updated = rules.filter((_, i) => i !== index)
    onChange(updated)
    onRulesChanged?.(updated, 'remove')
    if (editingIndex === index) cancelEdit()
  }

  function handleDragStart(index: number) {
    setDragIndex(index)
  }

  function handleDragOver(e: React.DragEvent, overIndex: number) {
    e.preventDefault()
    if (dragIndex === null || dragIndex === overIndex) return
    const updated = [...rules]
    const [moved] = updated.splice(dragIndex, 1)
    updated.splice(overIndex, 0, moved)
    onChange(updated)
    // If we were editing the dragged rule, follow it to its new position
    if (editingIndex === dragIndex) setEditingIndex(overIndex)
    setDragIndex(overIndex)
  }

  function handleDragEnd() {
    setDragIndex(null)
  }

  function saveAsTemplate() {
    const name = templateName.trim()
    if (!name) {
      setError('Enter a template name')
      return
    }
    if (name.length > MAX_TEMPLATE_NAME_LENGTH) {
      setError(`Template name must be ${MAX_TEMPLATE_NAME_LENGTH} characters or fewer`)
      return
    }
    if (rules.length === 0) {
      setError('No rules to save as template')
      return
    }
    try {
      saveRuleTemplate(name, rules)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save template')
      return
    }
    setTemplateName('')
    setShowTemplateModal(false)
    setError(null)
  }

  /** Adds the template's rules to the current list, skipping rules already present. */
  function loadTemplate(templateId: string) {
    const template = templates.find((t) => t.id === templateId)
    if (!template) return
    const additions = template.rules.filter((rule) => !isDuplicateLabel(rule))
    if (additions.length === 0) {
      setWarning('All rules from this template are already added')
      return
    }
    const updated = [...rules, ...additions.map((rule) => ({ ...rule }))]
    onChange(updated)
    onRulesChanged?.(updated, 'add')
    setError(null)
    setWarning(null)
  }

  function deleteTemplate(templateId: string) {
    deleteRuleTemplate(templateId)
    if (selectedTemplateId === templateId) setSelectedTemplateId(null)
  }

  function openSaveTemplateModal() {
    if (rules.length === 0) {
      setError('No rules to save as template')
      return
    }
    setShowTemplateModal(true)
  }

  /** Fetch the last 20 transactions for the contract from Horizon. */
  async function fetchRecentTransactions(): Promise<HorizonTransaction[]> {
    if (!contractId) return []
    const horizonBase = HORIZON_URLS[network]
    const url = `${horizonBase}/accounts/${contractId}/transactions?order=desc&limit=20`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Horizon returned ${res.status}`)
    const data = await res.json()
    return (data?.records ?? []) as HorizonTransaction[]
  }

  /** Fetch operations for a single transaction. */
  async function fetchOperations(tx: HorizonTransaction): Promise<HorizonOperation[]> {
    const horizonBase = HORIZON_URLS[network]
    const opsUrl = tx._links?.operations?.href ?? `${horizonBase}/transactions/${tx.hash}/operations`
    const cleanUrl = opsUrl.replace(/\{[^}]+\}/, '')
    const res = await fetch(cleanUrl)
    if (!res.ok) return []
    const data = await res.json()
    return (data?.records ?? []) as HorizonOperation[]
  }

  /** Show Test Rule only when the draft has enough configuration to evaluate. */
  function isDraftTestable(): boolean {
    if (draft.type === 'LargeTransfer') {
      return draft.asset ? (draft.threshold ?? 0) > 0 : (draft.threshold_xlm ?? 0) > 0
    }
    if (draft.type === 'FunctionCalled' || draft.type === 'FunctionCallCount') return !!draft.function_name?.trim()
    if (draft.type === 'AdminFunctionCalled') return (draft.function_names?.length ?? 0) > 0
    if (draft.type === 'LedgerSequenceRange') {
      return draft.ledger_from !== undefined && draft.ledger_to !== undefined
    }
    return true
  }

  async function handleTestRule() {
    if (!validateDraft()) return
    if (!contractId) {
      setError('Enter a contract ID first to test the rule against recent transactions')
      return
    }

    setDryRunStatus('running')
    setDryRunResult(null)
    setDryRunError(null)

    try {
      const txs = await fetchRecentTransactions()
      const matchedHashes: string[] = []
      for (const tx of txs) {
        const ops = await fetchOperations(tx)
        if (evaluateRule(draft, tx, ops)) matchedHashes.push(tx.hash)
      }
      setDryRunResult({ total: txs.length, matched: matchedHashes.length, matchedHashes })
      setDryRunStatus('done')
    } catch (err) {
      setDryRunError(err instanceof Error ? err.message : 'Failed to fetch transactions')
      setDryRunStatus('error')
    }
  }

  // Import rules from a txwatch-core TOML config (#646)
  const [importMessage, setImportMessage] = useState<string | null>(null)
  const tomlInputRef = useRef<HTMLInputElement>(null)

  const handleTomlFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const { rules: imported, skipped } = parseRulesToml(await file.text())
    if (imported.length > 0) {
      const updated = [...rules, ...imported]
      onChange(updated)
      onRulesChanged?.(updated, 'add')
    }
    setImportMessage(
      `Imported ${imported.length} ${imported.length === 1 ? 'rule' : 'rules'}` +
        (skipped > 0 ? `, skipped ${skipped} invalid` : ''),
    )
  }

  const liveThresholdError =
    draft.type === 'LargeTransfer' && decimalsError && draft.asset ? decimalsError : null
  const liveFunctionNameError =
    (draft.type === 'FunctionCalled' || draft.type === 'FunctionCallCount') &&
    draft.function_name &&
    !isValidFunctionName(draft.function_name.trim())
      ? 'Function name must start with a letter or underscore, contain only alphanumeric characters and underscores'
      : null
  const liveNameError = draft.name && draft.name.length > 60 ? 'Rule name must be 60 characters or fewer' : null

  const ruleCountWarning = rules.length > RULE_COUNT_WARNING_THRESHOLD

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => tomlInputRef.current?.click()}
          className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-zinc-600"
        >
          Import from TOML
        </button>
        <input
          ref={tomlInputRef}
          type="file"
          accept=".toml,text/plain"
          className="hidden"
          onChange={handleTomlFile}
          aria-label="TOML rule config file"
        />
        {importMessage && <p role="status" className="text-xs text-zinc-400">{importMessage}</p>}
        <a
          href={ALERT_RULES_DOC_URL}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-indigo-400 hover:text-indigo-300"
        >
          Alert rules reference
        </a>
      </div>

      <div
        data-testid="rule-count-badge"
        className="text-xs text-zinc-500"
      >
        {rules.length} {rules.length === 1 ? 'rule' : 'rules'}
      </div>
      {ruleCountWarning && (
        <p data-testid="rule-count-warning" className="text-xs text-amber-400">
          Rules beyond {RULE_COUNT_WARNING_THRESHOLD} may cause core-engine evaluation slowdowns.
        </p>
      )}

      <div className="bg-zinc-800/50 border border-zinc-700 rounded-lg p-4 space-y-3">
        {/* Rule Type */}
        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-1">Rule Type</label>
          <select
            aria-label="Rule type"
            value={draft.type}
            onChange={(e) => handleTypeChange(e.target.value as AlertRuleType)}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
          >
            {RULE_TYPE_ORDER.map((t) => (
              <option key={t} value={t}>
                {RULE_EDITOR_REGISTRY[t].label}
              </option>
            ))}
          </select>
          <p className="text-xs text-zinc-500 mt-1">{RULE_EDITOR_REGISTRY[draft.type]?.example}</p>
          <RuleDocsDrawer type={draft.type} />
        </div>

        {hasSpec && (
          <datalist id={datalistId}>
            {specFunctions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        )}

        {(draft.type === 'FunctionCalled' || draft.type === 'FunctionCallCount' || draft.type === 'AdminFunctionCalled') && specLoading && (
          <p className="text-xs text-zinc-500">Loading contract functions…</p>
        )}

        {(() => {
          const entry = RULE_EDITOR_REGISTRY[draft.type]
          const Editor = entry?.Editor
          if (!Editor) return null
          return (
            <Editor
              draft={draft}
              updateDraft={updateDraft}
              ctx={{
                exportedFunctions,
                specFunctions,
                specLoading,
                hasSpec,
                datalistId,
                decimalsLoading,
                decimalsError,
                tokenDecimals,
                liveThresholdError,
                liveFunctionNameError,
                onAssetChange: handleAssetChange,
                wrapRuleOptions: WRAP_RULE_OPTIONS,
              }}
            />
          )
        })()}

        {/* Optional rule name */}
        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-1">
            Rule Name <span className="text-zinc-600">(optional, max 60 chars)</span>
          </label>
          <input
            type="text"
            placeholder='e.g. "Treasury withdraw"'
            maxLength={60}
            value={draft.name ?? ''}
            onChange={(e) => updateDraft({ name: e.target.value || undefined })}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
          />
          {draft.name !== undefined && (
            <p className="text-xs text-zinc-600 mt-0.5 text-right">{draft.name.length}/60</p>
          )}
          {liveNameError && <p className="text-xs text-red-400 mt-1">{liveNameError}</p>}
        </div>

        {error && !showTemplateModal && error !== liveFunctionNameError && error !== liveThresholdError && error !== liveNameError && (
          <p className="text-xs text-red-400">{error}</p>
        )}
        {warning && <p className="text-xs text-amber-400">{warning}</p>}
        {specWarning && <p className="text-xs text-amber-400">{specWarning}</p>}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={addRule}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 4v16m8-8H4"
              />
            </svg>
            {editingIndex !== null ? 'Update Rule' : 'Add Rule'}
          </button>

          {editingIndex !== null && (
            <button
              type="button"
              onClick={cancelEdit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-sm font-medium text-white transition-colors"
            >
              Cancel
            </button>
          )}

          {contractId && isDraftTestable() && (
            <button
              type="button"
              onClick={handleTestRule}
              disabled={dryRunStatus === 'running'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-700 hover:bg-zinc-600 disabled:opacity-50 text-sm font-medium text-white transition-colors"
            >
              {dryRunStatus === 'running' ? 'Testing…' : 'Test Rule'}
            </button>
          )}

          <button
            type="button"
            onClick={openSaveTemplateModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-sm font-medium text-white transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
              />
            </svg>
            Save as Template
          </button>
        </div>

        {dryRunStatus === 'done' && dryRunResult && (
          <p className="text-xs text-zinc-400">
            Matched {dryRunResult.matched} of {dryRunResult.total} recent transactions
          </p>
        )}
        {dryRunStatus === 'error' && dryRunError && (
          <p className="text-xs text-red-400">{dryRunError}</p>
        )}
      </div>

      {/* Rule Templates — rendered only once a template exists, so this
          section never adds an extra <select> (and the "Rule type" select
          stays the only unnamed combobox) while the builder is empty. */}
      {templates.length > 0 && (
        <div className="bg-zinc-800/50 border border-zinc-700 rounded-lg p-4 space-y-2">
          <label htmlFor="rule-template-select" className="block text-xs font-medium text-zinc-400">
            Load a rule template
          </label>
          <div className="flex flex-wrap gap-2">
            <select
              id="rule-template-select"
              aria-label="Load a rule template"
              value={selectedTemplateId ?? ''}
              onChange={(e) => setSelectedTemplateId(e.target.value || null)}
              className="flex-1 min-w-[10rem] bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
            >
              <option value="">— select a template —</option>
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name} ({template.rules.length} rule{template.rules.length !== 1 ? 's' : ''})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => selectedTemplateId && loadTemplate(selectedTemplateId)}
              disabled={!selectedTemplateId}
              className="px-3 py-2 rounded-lg bg-zinc-700 hover:bg-zinc-600 text-sm font-medium text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Apply template
            </button>
            <button
              type="button"
              onClick={() => selectedTemplateId && deleteTemplate(selectedTemplateId)}
              disabled={!selectedTemplateId}
              className="px-3 py-2 rounded-lg border border-zinc-700 hover:border-red-500/60 hover:text-red-300 text-sm text-zinc-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Delete template
            </button>
          </div>
        </div>
      )}

      {/* Rule list */}
      {rules.length > 0 && (
        <ul className="space-y-2" aria-label="Alert rules — drag to reorder">
          {rules.map((rule, i) => {
            const known = isKnownRuleType(rule.type)
            return (
              <li
                key={i}
                draggable
                aria-grabbed={dragIndex === i}
                onDragStart={() => handleDragStart(i)}
                onDragOver={(e) => handleDragOver(e, i)}
                onDragEnd={handleDragEnd}
                className={`flex items-center justify-between rounded-lg px-3 py-2 border cursor-grab active:cursor-grabbing ${
                  editingIndex === i ? 'bg-indigo-900/30 border-indigo-600' : 'bg-zinc-900 border-zinc-800'
                } ${dragIndex === i ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  {known ? (
                    <AlertRuleBadge type={rule.type} asset={rule.asset} name={rule.name} functionName={rule.function_name} minCount={rule.min_count} />
                  ) : (
                    <span
                      className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border bg-zinc-700/40 text-zinc-300 border-zinc-600"
                      title="This rule type isn't supported by this version of the dashboard, so it is preserved as-is and cannot be edited here."
                    >
                      Unsupported rule type — preserved as-is
                    </span>
                  )}
                  {rule.name && (
                    <span className="text-xs font-medium text-zinc-200">{rule.name}</span>
                  )}
                  {known && formatRuleSummary(rule) && (
                    <span className="text-xs font-mono text-zinc-400">
                      {formatRuleSummary(rule)}
                    </span>
                  )}
                  {!known && (
                    <code className="text-xs font-mono text-zinc-500 break-all">
                      {JSON.stringify(rule)}
                    </code>
                  )}
                </div>
                <div className="flex gap-1 ml-2">
                  {known && (
                    <button
                      type="button"
                      onClick={() => startEdit(i)}
                      className="text-zinc-600 hover:text-indigo-400 transition-colors"
                      aria-label="Edit rule"
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                        />
                      </svg>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => removeRule(i)}
                    className="text-zinc-600 hover:text-red-400 transition-colors"
                    aria-label="Remove rule"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {/* Save Template Modal */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-template-title"
            className="bg-zinc-900 border border-zinc-700 rounded-xl p-6 max-w-lg w-full space-y-4"
          >
            <h3 id="save-template-title" className="text-lg font-semibold text-zinc-100">
              Save Rule Template
            </h3>
            <p className="text-sm text-zinc-400">
              Save the current {rules.length} rule{rules.length !== 1 ? 's' : ''} as a reusable
              template.
            </p>
            <div>
              <label
                htmlFor="template-name"
                className="block text-sm font-medium text-zinc-300 mb-2"
              >
                Template Name
              </label>
              <input
                id="template-name"
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="e.g. High Value Transfers, Admin Functions"
                maxLength={MAX_TEMPLATE_NAME_LENGTH}
                className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
              />
            </div>
            {error && <p className="text-xs text-red-400">{error}</p>}
            <div className="flex gap-3 pt-2">
              <button
                onClick={saveAsTemplate}
                className="flex-1 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
              >
                Save Template
              </button>
              <button
                onClick={() => setShowTemplateModal(false)}
                className="flex-1 px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
