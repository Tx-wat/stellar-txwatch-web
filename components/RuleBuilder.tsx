'use client'

import { useState, useEffect } from 'react'
import { AlertRule, AlertRuleType, Network } from '@/types'
import { useState, useEffect, useRef, type ChangeEvent } from 'react'
import { AlertRule, AlertRuleType } from '@/types'
import { formatRuleSummary } from '@/lib/format'
import { parseRulesToml } from '@/lib/tomlRules'
import { HORIZON_URLS } from '@/lib/stellar'
import { MAX_TEMPLATE_NAME_LENGTH } from '@/lib/constants'
import AlertRuleBadge from './AlertRuleBadge'
import { fetchContractFunctions } from '@/lib/api'
import type { Network } from '@/types'
import {
  getRuleTemplates,
  saveRuleTemplate,
  deleteRuleTemplate,
  onRuleTemplatesChange,
} from '@/lib/ruleTemplates'

const RULE_TYPES: AlertRuleType[] = [
  'AnyTransaction',
  'LargeTransfer',
  'FunctionCalled',
  'AdminFunctionCalled',
  'TransactionFailed',
  'HighFee',
  'SorobanInvocation',
  'InsufficientFunds',
  'SourceAccountMatch',
  'TimeWindow',
]
const RULE_EXAMPLES: Record<AlertRuleType, string> = {
  'AnyTransaction': 'Alert on every transaction',
  'LargeTransfer': 'Alert when transfer amount exceeds threshold',
  'FunctionCalled': 'Alert when a specific function is called',
  'AdminFunctionCalled': 'Alert when admin functions are called',
  'TransactionFailed': 'Alert on failed transactions',
  'HighFee': 'Alert when a transaction fee exceeds threshold',
  AnyTransaction: 'Alert on every transaction',
  LargeTransfer: 'Alert when transfer amount exceeds threshold',
  FunctionCalled: 'Alert when a specific function is called',
  AdminFunctionCalled: 'Alert when admin functions are called',
  TransactionFailed: 'Alert on failed transactions',
  SorobanInvocation: 'Alert on any Soroban contract invocation',
  InsufficientFunds: 'Alert when a transaction fails due to insufficient funds',
  SourceAccountMatch: 'Alert when a transaction originates from a specific source account',
  TimeWindow: 'Alert only when transactions occur within specified UTC hours or weekdays',
}

const ALERT_RULES_DOC_URL = '/docs/ALERT_RULES.md'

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
    case 'AdminFunctionCalled': {
      const names = (rule.function_names ?? []).map((name) => name.toLowerCase())
      if (names.length === 0) return false
      return ops.some((op) => {
        const fn = op.function_name?.toLowerCase()
        return !!fn && names.includes(fn)
      })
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

const TEMPLATE_STORAGE_KEY = STORAGE_KEYS.RULE_TEMPLATES
const ALERT_RULES_DOC_URL = 'https://docs.txwatch.dev/alert-rules'
/** Rules beyond this count may cause core-engine evaluation slowdowns. */
const RULE_COUNT_WARNING_THRESHOLD = 20

interface DryRunResult {
  matched: number
  total: number
  matchedHashes: string[]
}

const G_ADDRESS_REGEX = /^G[A-Z2-7]{55}$/
const SAC_CONTRACT_ID_REGEX = /^C[A-Z2-7]{55}$/

function loadTemplates(): RuleTemplate[] {
  if (typeof window === 'undefined') return []
  try {
    return JSON.parse(window.localStorage.getItem(TEMPLATE_STORAGE_KEY) ?? '[]')
  } catch {
    return []
  }
}

function saveTemplates(templates: RuleTemplate[]) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(templates))
}

/** Per-rule summary row exposed to the add-contract review step (#794). */
export interface RuleSummaryRow {
  /** Index of the rule in the `rules` array (also the jump-to-rule anchor id). */
  index: number
  /** DOM id of the rule row, usable as a jump-to-rule anchor target. */
  anchorId: string
  type: AlertRuleType
  name?: string
  /** Human-readable summary produced by `formatRuleSummary`. */
  summary: string
  /** Duplicate warning message when this rule duplicates an earlier rule. */
  duplicateWarning: string | null
}

/** Returns the DOM id used as the jump-to-rule anchor for a rule index. */
export function ruleAnchorId(index: number): string {
  return `rule-builder-rule-${index}`
}

/** Builds per-rule summary rows (with duplicate warnings) from a rule list. */
export function buildRuleSummaryRows(rules: AlertRule[]): RuleSummaryRow[] {
  return rules.map((rule, index) => {
    const duplicate = rules
      .slice(0, index)
      .some((earlier) => rulesAreDuplicates(rule, earlier))
    return {
      index,
      anchorId: ruleAnchorId(index),
      type: rule.type,
      name: rule.name,
      summary: formatRuleSummary(rule),
      duplicateWarning: duplicate ? 'This rule already exists' : null,
    }
  })
}

/** Structural duplicate check shared by the builder and the review step. */
export function rulesAreDuplicates(a: AlertRule, b: AlertRule): boolean {
  if (a.type !== b.type) return false
  if (a.type === 'LargeTransfer') {
    return (
      (a.asset ?? null) === (b.asset ?? null) &&
      (a.asset ? a.threshold : a.threshold_xlm) === (b.asset ? b.threshold : b.threshold_xlm)
    )
  }
  if (a.type === 'FunctionCalled') return a.function_name === b.function_name
  if (a.type === 'AdminFunctionCalled') {
    const aNames = [...(a.function_names ?? [])].sort().join(',')
    const bNames = [...(b.function_names ?? [])].sort().join(',')
    return aNames === bNames
  }
  if (a.type === 'HighFee') return a.threshold_stroops === b.threshold_stroops
  if (a.type === 'SourceAccountMatch') return a.source_account === b.source_account
  if (a.type === 'TimeWindow') {
    return (
      [...(a.hours_utc ?? [])].sort().join(',') === [...(b.hours_utc ?? [])].sort().join(',') &&
      [...(a.weekdays ?? [])].sort().join(',') === [...(b.weekdays ?? [])].sort().join(',') &&
      a.wrap_rule === b.wrap_rule
    )
  }
  return true // AnyTransaction, TransactionFailed, SorobanInvocation, InsufficientFunds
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
  /** Contract ID and network used by the Test Rule dry-run. */
  /** Contract ID whose Soroban spec should be fetched for function-name
   *  autocomplete. Shared across the FunctionCalled and AdminFunctionCalled
   *  inputs. When omitted, those inputs fall back to plain free text. */
  contractId?: string
  network?: Network
  /** Optional callback receiving per-rule summary rows (including duplicate
   *  warnings) so the add-contract review step can render them verbatim (#794). */
  onRuleSummariesChange?: (rows: RuleSummaryRow[]) => void
}

const emptyRule = (): AlertRule => ({ type: 'AnyTransaction' })

const SAC_CONTRACT_ID_REGEX = /^C[A-Z2-7]{55}$/

const ALERT_RULES_DOC_URL = 'https://github.com/Tx-wat/stellar-txwatch-web/wiki/alert-rules'

interface DryRunResult {
  matched: number
  total: number
  matchedHashes: string[]
}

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

export default function RuleBuilder({
  rules,
  onChange,
  onRulesChanged,
  exportedFunctions,
  contractId,
  network = 'testnet',
}: RuleBuilderProps) {
export default function RuleBuilder({ rules, onChange, onRulesChanged, contractId, network = 'testnet' }: RuleBuilderProps) {
  const [draft, setDraft] = useState<AlertRule>(emptyRule())
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [warning, setWarning] = useState<string | null>(null)
  const [templates, setTemplates] = useState<RuleTemplate[]>([])
  const [showTemplateModal, setShowTemplateModal] = useState(false)
  const [templateName, setTemplateName] = useState('')
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)
  const [decimalsLoading, setDecimalsLoading] = useState(false)
  const [decimalsError, setDecimalsError] = useState<string | null>(null)
  const [tokenDecimals, setTokenDecimals] = useState<number | null>(null)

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

  // LargeTransfer token-decimals lookup state (kept local; unrelated to #626).
  const [tokenDecimals, setTokenDecimals] = useState<number | null>(null)
  const [decimalsError, setDecimalsError] = useState<string | null>(null)
  const [decimalsLoading, setDecimalsLoading] = useState(false)

  function unknownFunctionNames(): string[] {
    if (!hasSpec) return []
    if (draft.type === 'FunctionCalled') {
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

  // Expose per-rule summary rows (with duplicate warnings) to the review step (#794).
  useEffect(() => {
    onRuleSummariesChange?.(buildRuleSummaryRows(rules))
  }, [rules, onRuleSummariesChange])

  // Token decimals state for SAC/token thresholds
  const [tokenDecimals, setTokenDecimals] = useState<number | null>(null)
  const [decimalsError, setDecimalsError] = useState<string | null>(null)
  const [decimalsLoading, setDecimalsLoading] = useState(false)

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
    return rules.some((rule) => rulesAreDuplicates(newRule, rule))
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
        return
      }
      if (!isValidFunctionName(draft.function_name.trim())) {
        setError(
          'Function name must start with a letter or underscore, contain only alphanumeric characters and underscores'
        )
        return false
      }
    }
    if (draft.type === 'AdminFunctionCalled') {
      if (!draft.function_names?.length) {
        setError('Enter at least one function name')
        return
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
    if (draft.type === 'TimeWindow') {
      if (!draft.hours_utc?.length && !draft.weekdays?.length) {
        setError('Enter at least one UTC hour or weekday')
        return false
      }
    }
    return true
  }

    if (draft.type === 'AdminFunctionCalled') {
      draft.function_names = [...(draft.function_names ?? [])].sort()
    }
    const newRule = { ...draft }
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

  // Dry-run evaluation against recent transactions is not implemented yet;
  // keep the hook point stubbed so the UI doesn't offer a non-functional
  // action (out of scope for #626).
  function isDraftTestable(): boolean {
    return false
  }

  function handleTestRule() {
    // no-op: see isDraftTestable above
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
    const existing = loadTemplates()
    const newTemplate: RuleTemplate = {
      id: newTemplateId(),
      name: templateName.trim(),
      rules: [...rules],
      created_at: Date.now(),
    }
    saveTemplates([...existing, newTemplate])
    setTemplates([...existing, newTemplate])
    setTemplateName('')
    setShowTemplateModal(false)
  }

  /** Adds the template's rules to the current list, skipping rules already present. */
  function loadTemplate(templateId: string) {
    const template = templates.find((t) => t.id === templateId)
    if (template) {
      onChange([...template.rules])
      onRulesChanged?.([...template.rules], 'add')
    }

    const updated = [...rules, ...additions.map((rule) => ({ ...rule }))]
    onChange(updated)
    onRulesChanged?.(updated, 'add')
    setError(null)
    setWarning(null)
  }

  function deleteTemplate(templateId: string) {
    const updated = loadTemplates().filter((t) => t.id !== templateId)
    saveTemplates(updated)
    setTemplates(updated)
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
    if (!contractId) return []
    const horizonBase = HORIZON_URLS[network]
    const opsUrl = tx._links?.operations?.href ?? `${horizonBase}/transactions/${tx.hash}/operations`
    const cleanUrl = opsUrl.replace(/\{[^}]+\}/, '')
    const res = await fetch(cleanUrl)
    if (!res.ok) return []
    const data = await res.json()
    return (data?.records ?? []) as HorizonOperation[]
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

  /** Show Test Rule only when the draft has enough configuration to evaluate. */
  function isDraftTestable(): boolean {
    if (draft.type === 'LargeTransfer') {
      return draft.asset ? (draft.threshold ?? 0) > 0 : (draft.threshold_xlm ?? 0) > 0
    }
    if (draft.type === 'FunctionCalled') return !!draft.function_name?.trim()
    if (draft.type === 'AdminFunctionCalled') return (draft.function_names?.length ?? 0) > 0
    return true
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
      </div>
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
            {RULE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <p className="text-xs text-zinc-500 mt-1">{RULE_EXAMPLES[draft.type]}</p>
        </div>

        {/* LargeTransfer inputs */}
        {draft.type === 'LargeTransfer' && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Asset <span className="text-zinc-600">(optional — SAC/token contract ID)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. C... (leave empty for XLM)"
                value={draft.asset ?? ''}
                onChange={(e) => handleAssetChange(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
              />
              {decimalsLoading && (
                <p className="text-xs text-zinc-500 mt-1">Fetching token decimals…</p>
              )}
              {!decimalsLoading && decimalsError && (
                <p className="text-xs text-red-400 mt-1">{decimalsError}</p>
              )}
              {!decimalsLoading && !decimalsError && tokenDecimals !== null && (
                <p className="text-xs text-zinc-500 mt-1">Token decimals: {tokenDecimals}</p>
              )}            </div>
            {draft.asset ? (
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Threshold (token units)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="e.g. 1000"
                  value={draft.threshold ?? ''}
                  onChange={(e) =>
                    updateDraft({ threshold: parseFloat(e.target.value) || undefined })
                  }
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
                />
                {liveThresholdError && <p className="text-xs text-red-400 mt-1">{liveThresholdError}</p>}
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Threshold (XLM)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="e.g. 10000"
                  value={draft.threshold_xlm ?? ''}
                  onChange={(e) =>
                    updateDraft({ threshold_xlm: parseFloat(e.target.value) || undefined })
                  }
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
                />
                {liveThresholdError && <p className="text-xs text-red-400 mt-1">{liveThresholdError}</p>}
              </div>
            )}
          </div>
        )}

        {draft.type === 'HighFee' && (
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Threshold (stroops) <span className="text-zinc-600">(1 XLM = 10,000,000 stroops)</span>
            </label>
            <input
              type="number"
              min="1"
              step="1"
              placeholder="e.g. 100000"
              value={draft.threshold_stroops ?? ''}
              onChange={(e) => updateDraft({ threshold_stroops: parseInt(e.target.value, 10) || undefined })}
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
        )}

        {/* FunctionCalled input */}
        {hasSpec && (
          <datalist id={datalistId}>
            {specFunctions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        )}

        {(draft.type === 'FunctionCalled' || draft.type === 'AdminFunctionCalled') && specLoading && (
          <p className="text-xs text-zinc-500">Loading contract functions…</p>
        )}

        {draft.type === 'FunctionCalled' && (
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Function Name</label>
            <input
              type="text"
              list={hasSpec ? datalistId : undefined}
              placeholder="e.g. transfer"
              value={draft.function_name ?? ''}
              onChange={(e) => updateDraft({ function_name: e.target.value })}
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
            />
            {liveFunctionNameError && <p className="text-xs text-red-400 mt-1">{liveFunctionNameError}</p>}
          </div>
        )}

        {/* AdminFunctionCalled input */}
        {draft.type === 'AdminFunctionCalled' && (
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Function Names <span className="text-zinc-600">(comma separated)</span>
            </label>
            <input
              type="text"
              list={hasSpec ? datalistId : undefined}
              placeholder="e.g. set_admin, upgrade, migrate"
              value={draft.function_names?.join(', ') ?? ''}
              onChange={(e) =>
                updateDraft({
                  function_names: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
        )}

        {/* SourceAccountMatch input */}
        {draft.type === 'SourceAccountMatch' && (
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">
              Source Account <span className="text-zinc-600">(Stellar G-address)</span>
            </label>
            <input
              type="text"
              placeholder="e.g. GABC...XYZ"
              value={draft.source_account ?? ''}
              onChange={(e) => updateDraft({ source_account: e.target.value.trim() || undefined })}
              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
            />
            <p className="text-xs text-zinc-500 mt-1">
              Triggers when a transaction's source account matches this address.
            </p>
          </div>
        )}

        {/* TimeWindow inputs */}
        {draft.type === 'TimeWindow' && (
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                UTC Hours{' '}
                <span className="text-zinc-600">(comma separated, 0–23, optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. 9, 10, 11, 14"
                value={draft.hours_utc?.join(', ') ?? ''}
                onChange={(e) =>
                  updateDraft({ hours_utc: parseIntList(e.target.value) })
                }
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Weekdays{' '}
                <span className="text-zinc-600">
                  (comma separated, 0=Mon … 6=Sun, optional)
                </span>
              </label>
              <input
                type="text"
                placeholder="e.g. 0, 1, 2, 3, 4"
                value={draft.weekdays?.join(', ') ?? ''}
                onChange={(e) =>
                  updateDraft({ weekdays: parseIntList(e.target.value) })
                }
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Wrap Rule <span className="text-zinc-600">(optional — apply window to this rule type)</span>
              </label>
              <select
                value={draft.wrap_rule ?? ''}
                onChange={(e) =>
                  updateDraft({ wrap_rule: e.target.value || undefined })
                }
                className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
              >
                <option value="">— none —</option>
                {WRAP_RULE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <p className="text-xs text-zinc-500 mt-1">
                When set, the time window constrains this inner rule type instead of all transactions.
              </p>
            </div>
          </div>
        )}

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

        {error && !showTemplateModal && <p className="text-xs text-red-400">{error}</p>}
        {warning && <p className="text-xs text-amber-400">{warning}</p>}
        {specWarning && <p className="text-xs text-amber-400">{specWarning}</p>}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={addRule}
            disabled={isAddDisabled}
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
      </div>

      {/* Rule list */}
      {rules.length > 0 && (
        <ul className="space-y-2" aria-label="Alert rules — drag to reorder">
          {rules.map((rule, i) => (
            <li
              key={i}
              id={ruleAnchorId(i)}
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
                <AlertRuleBadge type={rule.type} asset={rule.asset} name={rule.name} />
                {rule.name && (
                  <span className="text-xs font-medium text-zinc-200">{rule.name}</span>
                )}
                {formatRuleSummary(rule) && (
                  <span className="text-xs font-mono text-zinc-400">
                    {formatRuleSummary(rule)}
                  </span>
                )}
                {rules.slice(0, i).some((earlier) => rulesAreDuplicates(rule, earlier)) && (
                  <span className="text-xs text-amber-400">This rule already exists</span>
                )}
              </div>
              <div className="flex gap-1 ml-2">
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
          ))}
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
                maxLength={50}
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

      {/* Load Templates */}
      {templates.length > 0 && (
        <div className="bg-zinc-800/50 border border-zinc-700 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium text-zinc-300">Rule Templates ({templates.length})</h4>
            <button
              onClick={() => setSelectedTemplateId(selectedTemplateId ? null : templates[0]?.id || null)}
              className="text-xs text-indigo-400 hover:text-indigo-300"
            >
              {selectedTemplateId ? 'Show Less' : 'View All'}
            </button>
          </div>
          <h4 className="text-sm font-medium text-zinc-300">
            Rule Templates ({templates.length})
          </h4>
          <div className="flex flex-wrap gap-2">
            {(selectedTemplateId ? templates : templates.slice(0, 3)).map((template) => (
              <button
                key={template.id}
                onClick={() => loadTemplate(template.id)}
                className="flex items-center gap-2 px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-300 hover:bg-zinc-700 hover:border-zinc-600 transition-colors"
              >
                <span className="font-medium text-zinc-100">{template.name}</span>
                <span className="text-xs text-zinc-500">
                  {template.rules.length} rule{template.rules.length !== 1 ? 's' : ''}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    deleteTemplate(template.id)
                  }}
                  className="text-zinc-600 hover:text-red-400 ml-1"
                  aria-label="Delete template"
                >
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </button>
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
        <p className="text-xs text-zinc-500">
          Templates are saved in this browser and can be reused on any contract.
        </p>
      </div>
    </div>
  )
}
