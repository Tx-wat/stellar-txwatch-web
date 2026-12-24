'use client'

import dynamic from 'next/dynamic'
import { useState, useRef, useEffect, useMemo } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { getNetworkDetails } from '@stellar/freighter-api'
import { AlertRule, Network, WatchedContract } from '@/types'
import {
  isValidContractId,
  isValidUrl,
  isValidAccountId,
  checkContractExists,
} from '@/lib/stellar'
import { saveContract, getContracts } from '@/lib/storage'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { importContractsFromCsv, type CsvImportResult } from '@/lib/contractCsv'
import {
  buildImportReportCsv,
  buildImportReportSummary,
  type ImportReportRow,
} from '@/lib/contractImportReport'
import { sendTestWebhook } from '@/lib/api'
import { readLastRegistration, writeLastRegistration } from '@/lib/lastRegistration'
import PrefillNote from '@/components/PrefillNote'
import { useContracts } from '@/hooks/useContracts'
import { useFreighterConnection } from '@/hooks/useFreighterConnection'
import FreighterConnect from '@/components/FreighterConnect'
import Toast from '@/components/Toast'
import Button from '@/components/ui/Button'
import { useIsOffline } from '@/hooks/useConnectivity'
import { getConnectivitySnapshot } from '@/lib/connectivity'

const RuleBuilder = dynamic(() => import('@/components/RuleBuilder'), {
  ssr: false,
  loading: () => <div className="h-48 rounded-xl border border-zinc-800 bg-zinc-900/40 animate-pulse" aria-hidden="true" />,
})

const DRAFT_STORAGE_KEY = STORAGE_KEYS.NEW_CONTRACT_DRAFT

interface ContractDraft {
  label: string
  contractId: string
  network: Network
  webhookUrl: string
  fallbackWebhookUrl?: string
  rules: AlertRule[]
  group?: string
  tags?: string[]
}

interface FormErrors {
  label?: string
  contract_id?: string
  webhook_url?: string
  fallback_webhook_url?: string
  rules?: string
  wallet?: string
  network?: string
  signers?: string
}

const STELLAR_PUBLIC_KEY_FORMAT_REGEX = /^G[A-Z2-7]{55}$/

/** Mask a webhook secret for display in the review step. */
function maskSecret(secret: string): string {
  const trimmed = secret.trim()
  if (!trimmed) return ''
  if (trimmed.length <= 4) return '•'.repeat(trimmed.length)
  return `${'•'.repeat(Math.min(trimmed.length - 4, 8))}${trimmed.slice(-4)}`
}

/** Stable key describing a rule's type + parameters, used to detect duplicates. */
function ruleSignature(rule: AlertRule): string {
  const { type, ...params } = rule as unknown as Record<string, unknown>
  const sortedParams = Object.keys(params)
    .sort()
    .reduce<Record<string, unknown>>((acc, key) => {
      acc[key] = params[key]
      return acc
    }, {})
  return `${String(type)}:${JSON.stringify(sortedParams)}`
}

function describeRuleParams(rule: AlertRule): string {
  const { type: _type, ...params } = rule as unknown as Record<string, unknown>
  const entries = Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')
  if (entries.length === 0) return 'No parameters'
  return entries
    .map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
    .join(' · ')
}

function validateSignerPublicKey(key: string): string | null {
  if (!STELLAR_PUBLIC_KEY_FORMAT_REGEX.test(key)) {
    return 'Must be a valid Stellar public key (starts with G, 56 chars)'
  }
  if (!isValidAccountId(key)) {
    return 'Invalid Stellar public key: checksum does not verify'
  }
  return null
}

interface ImportRowError {
  line: number
  message: string
}

interface ImportSummary {
  imported: number
  skipped: number
  errors: ImportRowError[]
}

const VALID_NETWORKS: Network[] = ['testnet', 'mainnet', 'futurenet']
const CSV_HEADER = ['contract_id', 'label', 'network', 'webhook_url']

/** Fields that must never be echoed back in a downloadable report. */
const SECRET_LIKE_FIELD_PATTERN = /(secret|token|password|passwd|api[_-]?key|private[_-]?key|authorization|signature)/i

function maskSecretLikeValue(value: string): string {
  if (!value) return value
  if (value.length <= 4) return '***'
  return `${value.slice(0, 2)}***${value.slice(-2)}`
}

function sanitizeReportValue(field: string, value: string): string {
  if (SECRET_LIKE_FIELD_PATTERN.test(field)) return maskSecretLikeValue(value)
  return value
}

interface ConfirmDialogProps {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/** Small local dialog so the form has no dependency on a removed component. */
function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onCancel])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="leave-confirm-title"
        aria-describedby="leave-confirm-message"
        className="w-full max-w-md rounded-xl border border-zinc-700 bg-zinc-900 p-6 shadow-xl"
      >
        <h2 id="leave-confirm-title" className="text-lg font-semibold text-zinc-100">
          {title}
        </h2>
        <p id="leave-confirm-message" className="mt-2 text-sm text-zinc-400">
          {message}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button onClick={onCancel} variant="ghost" size="lg">
            {cancelLabel}
          </Button>
          <Button onClick={onConfirm} variant="secondary" size="lg">
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { current += '"'; i++ }
        else inQuotes = false
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      cells.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current)
  return cells.map((c) => c.trim())
}
type ImportSummary = CsvImportResult

export default function NewContractPage() {
  const offline = useIsOffline()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { isConnected, publicKey } = useFreighterConnection()
  const { contracts, add: addContract } = useContracts()
  const [networkWarning, setNetworkWarning] = useState<string | null>(null)
  const [label, setLabel] = useState('')
  const [group, setGroup] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  const [contractId, setContractId] = useState('')
  const [network, setNetwork] = useState<Network>('testnet')
  const [webhookUrl, setWebhookUrl] = useState('')
  const [fallbackWebhookUrl, setFallbackWebhookUrl] = useState('')
  const [webhookSecret, setWebhookSecret] = useState('')
  const [showSecret, setShowSecret] = useState(false)
  const [rules, setRules] = useState<AlertRule[]>([])
  const [signers, setSigners] = useState<string[]>([])
  const [signerInput, setSignerInput] = useState('')
  const [errors, setErrors] = useState<FormErrors>({})
  // The review step sits between validation and the actual save (#660)
  const [reviewing, setReviewing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reviewedRecord, setReviewedRecord] = useState<WatchedContract | null>(null)
  const [reviewErrors, setReviewErrors] = useState<string[]>([])
  const ruleSectionRef = useRef<HTMLDivElement | null>(null)
  const ruleRowRefs = useRef<Array<HTMLLIElement | null>>([])
  const [testStatus, setTestStatus] = useState<'idle' | 'sending' | 'ok' | 'error'>('idle')
  const [testError, setTestError] = useState<string | null>(null)
  const [testStatusCode, setTestStatusCode] = useState<number | null>(null)
  const [testBodyPreview, setTestBodyPreview] = useState<string | null>(null)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const [contractCheck, setContractCheck] = useState<'idle' | 'checking' | 'found' | 'not_found' | 'error'>('idle')
  const [draftRestored, setDraftRestored] = useState(false)
  const [saved, setSaved] = useState(false)
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false)
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null)
  const [importReportRows, setImportReportRows] = useState<ImportReportRow[]>([])
  const [importing, setImporting] = useState(false)
  // Which fields currently hold values prefilled from the last registration (#825)
  const [prefilled, setPrefilled] = useState<{ network: boolean; webhook: boolean }>({
    network: false,
    webhook: false,
  })
  const testAbortRef = useRef<AbortController | null>(null)
  const contractCheckSeqRef = useRef(0)
  const draftLoadedRef = useRef(false)
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const pendingNavigationRef = useRef<string | null>(null)
  const duplicateId = searchParams.get('duplicate')

  interface FormSnapshot {
    label: string
    group: string
    contractId: string
    network: Network
    webhookUrl: string
    fallbackWebhookUrl: string
    rules: AlertRule[]
  }
  const [initialValues, setInitialValues] = useState<FormSnapshot>({
    label: '',
    group: '',
    contractId: '',
    network: 'testnet',
    webhookUrl: '',
    fallbackWebhookUrl: '',
    rules: [],
  })

  useEffect(() => {
    document.title = 'Add Contract · TxWatch'
    return () => { testAbortRef.current?.abort() }
  }, [])

  // Hydrate the form from an existing contract when opened via ?duplicate=<id>.
  useEffect(() => {
    if (!duplicateId) return
    const source = getContracts().find((candidate) => candidate.id === duplicateId)
    if (source) {
      const hydrated: FormSnapshot = {
        label: `${source.label} (copy)`,
        group: source.group ?? '',
        contractId: source.contract_id,
        network: source.network,
        webhookUrl: source.webhook_url,
        fallbackWebhookUrl: source.fallback_webhook_url ?? '',
        rules: source.rules,
      }
      setLabel(hydrated.label)
      setGroup(hydrated.group)
      setContractId(hydrated.contractId)
      setNetwork(hydrated.network)
      setWebhookUrl(hydrated.webhookUrl)
      setFallbackWebhookUrl(hydrated.fallbackWebhookUrl)
      setRules(hydrated.rules)
      setInitialValues(hydrated)
    }
  }, [duplicateId])

  const isDirty = useMemo(() => {
    if (saved) return false
    return (
      label !== initialValues.label ||
      group !== initialValues.group ||
      contractId !== initialValues.contractId ||
      network !== initialValues.network ||
      webhookUrl !== initialValues.webhookUrl ||
      fallbackWebhookUrl !== initialValues.fallbackWebhookUrl ||
      JSON.stringify(rules) !== JSON.stringify(initialValues.rules)
    )
  }, [saved, label, group, contractId, network, webhookUrl, fallbackWebhookUrl, rules, initialValues])

  const existingGroups = useMemo(
    () =>
      Array.from(
        new Set(
          contracts
            .map((contract) => contract.group?.trim())
            .filter((value): value is string => Boolean(value))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [contracts]
  )

  useEffect(() => {
    if (!isDirty) return
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
      return ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty])

  function requestNavigation(target: string | null) {
    if (!isDirty) {
      if (target) router.push(target)
      else router.back()
      return
    }
    pendingNavigationRef.current = target
    setShowLeaveConfirm(true)
  }

  function handleLeaveConfirm() {
    setShowLeaveConfirm(false)
    const target = pendingNavigationRef.current
    pendingNavigationRef.current = null
    setSaved(true)
    if (target) router.push(target)
    else router.back()
  }

  function handleLeaveCancel() {
    setShowLeaveConfirm(false)
    pendingNavigationRef.current = null
  }

  async function runContractCheck(id: string, net: Network) {
    const trimmed = id.trim()
    if (!trimmed || !isValidContractId(trimmed) || getConnectivitySnapshot()) {
      setContractCheck('idle')
      return
    }
    const seq = ++contractCheckSeqRef.current
    setContractCheck('checking')
    try {
      const exists = await checkContractExists(net, trimmed)
      if (seq !== contractCheckSeqRef.current) return
      setContractCheck(exists ? 'found' : 'not_found')
    } catch {
      if (seq !== contractCheckSeqRef.current) return
      setContractCheck('error')
    }
  }

  // Restore draft on mount
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY)
      if (raw) {
        const draft = JSON.parse(raw) as Partial<ContractDraft>
        if (typeof draft.label === 'string') setLabel(draft.label)
        if (typeof draft.group === 'string') setGroup(draft.group)
        if (Array.isArray(draft.tags)) setTags(draft.tags)
        if (typeof draft.contractId === 'string') setContractId(draft.contractId)
        if (draft.network === 'testnet' || draft.network === 'mainnet' || draft.network === 'futurenet') {
          setNetwork(draft.network)
        }
        if (typeof draft.webhookUrl === 'string') setWebhookUrl(draft.webhookUrl)
        if (typeof draft.fallbackWebhookUrl === 'string') setFallbackWebhookUrl(draft.fallbackWebhookUrl)
        if (Array.isArray(draft.rules)) setRules(draft.rules)
        setInitialValues({
          label: typeof draft.label === 'string' ? draft.label : '',
          group: typeof draft.group === 'string' ? draft.group : '',
          contractId: typeof draft.contractId === 'string' ? draft.contractId : '',
          network:
            draft.network === 'mainnet' || draft.network === 'futurenet' ? draft.network : 'testnet',
          webhookUrl: typeof draft.webhookUrl === 'string' ? draft.webhookUrl : '',
          fallbackWebhookUrl: typeof draft.fallbackWebhookUrl === 'string' ? draft.fallbackWebhookUrl : '',
          rules: Array.isArray(draft.rules) ? draft.rules : [],
        })
        setDraftRestored(true)
      }
    } catch {
      // ignore storage/parse errors
    }
    draftLoadedRef.current = true
  }, [])

  // Prefill network and webhook host from the last successful registration (#825).
  // Skipped when a draft is being restored or the form opens to duplicate a contract.
  // Only non-secret attributes are prefilled: no label, contract ID, rules or secret.
  useEffect(() => {
    if (duplicateId) return
    try {
      if (sessionStorage.getItem(DRAFT_STORAGE_KEY)) return
    } catch {
      return
    }
    const last = readLastRegistration()
    if (!last) return
    setNetwork(last.network)
    if (last.webhookOrigin) setWebhookUrl(`${last.webhookOrigin}/`)
    setPrefilled({ network: true, webhook: last.webhookOrigin !== null })
  }, [duplicateId])

  function clearPrefill(field: 'network' | 'webhook') {
    if (field === 'network') setNetwork('testnet')
    else setWebhookUrl('')
    setPrefilled((prev) => ({ ...prev, [field]: false }))
  }

  // Debounced draft persistence (test results are intentionally excluded)
  useEffect(() => {
    if (!draftLoadedRef.current) return
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    draftTimerRef.current = setTimeout(() => {
      try {
        sessionStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({ label, group, tags, contractId, network, webhookUrl, fallbackWebhookUrl, rules })
        )
      } catch {
        // ignore storage errors
      }
    }, 400)
    return () => {
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    }
  }, [label, group, tags, contractId, network, webhookUrl, fallbackWebhookUrl, rules])

  function clearDraft() {
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    try {
      sessionStorage.removeItem(DRAFT_STORAGE_KEY)
    } catch {
      // ignore storage errors
    }
  }

  function handleDiscardDraft() {
    clearDraft()
    setLabel('')
    setGroup('')
    setTags([])
    setTagInput('')
    setContractId('')
    setNetwork('testnet')
    setWebhookUrl('')
    setFallbackWebhookUrl('')
    setRules([])
    setErrors({})
    setTestStatus('idle')
    setTestError(null)
    setTestStatusCode(null)
    setNetworkWarning(null)
    setDraftRestored(false)
    setSaved(false)
    setInitialValues({
      label: '',
      group: '',
      contractId: '',
      network: 'testnet',
      webhookUrl: '',
      fallbackWebhookUrl: '',
      rules: [],
    })
  }

  // Pre-fill the connected wallet as the first signer (only when empty)
  useEffect(() => {
    if (publicKey && signers.length === 0) {
      setSigners([publicKey])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publicKey])

  function handleWalletConnect() {
    setErrors((prev) => ({ ...prev, wallet: undefined }))
  }

  function addSigner() {
    const trimmed = signerInput.trim()
    if (!trimmed) return
    const signerError = validateSignerPublicKey(trimmed)
    if (signerError) {
      setErrors((prev) => ({ ...prev, signers: signerError }))
      return
    }
    if (signers.includes(trimmed)) {
      setErrors((prev) => ({ ...prev, signers: 'Signer already added' }))
      return
    }
    setSigners([...signers, trimmed])
    setSignerInput('')
    setErrors((prev) => ({ ...prev, signers: undefined }))
  }

  function removeSigner(key: string) {
    setSigners(signers.filter((s) => s !== key))
  }

  function handleTagKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      const trimmed = tagInput.trim().replace(/,$/, '')
      if (trimmed && !tags.includes(trimmed)) {
        setTags([...tags, trimmed])
      }
      setTagInput('')
    } else if (e.key === 'Backspace' && tagInput === '' && tags.length > 0) {
      setTags(tags.slice(0, -1))
    }
  }

  function removeTag(tag: string) {
    setTags(tags.filter((t) => t !== tag))
  }

  function validate(): FormErrors {
    const e: FormErrors = {}
    const trimmedLabel = label.trim()
    const trimmedContractId = contractId.trim()
    const trimmedWebhookUrl = webhookUrl.trim()
    const trimmedFallbackUrl = fallbackWebhookUrl.trim()

    if (!trimmedLabel) e.label = 'Label is required'
    if (!trimmedContractId) e.contract_id = 'Contract ID is required'
    else if (!isValidContractId(trimmedContractId)) e.contract_id = 'Must be a valid Soroban contract address (starts with C, 56 chars)'
    else {
      // Check for duplicate contract_id + network combination
      const isDuplicate = contracts.some(
        (c) => c.contract_id === trimmedContractId && c.network === network
      )
      if (isDuplicate) e.contract_id = `This contract is already registered on ${network}`
    }
    if (!trimmedWebhookUrl) e.webhook_url = 'Webhook URL is required'
    else if (!isValidUrl(trimmedWebhookUrl)) e.webhook_url = 'Must be a valid http/https URL'
    if (trimmedFallbackUrl && !isValidUrl(trimmedFallbackUrl)) {
      e.fallback_webhook_url = 'Must be a valid http/https URL'
    }
    if (rules.length === 0) e.rules = 'Add at least one alert rule'
    return e
  }

  async function checkNetworkMismatch(selectedNetwork: Network) {
    try {
      const { network: walletNetwork } = await getNetworkDetails()
      const networkMap: Record<string, string> = {
        testnet: 'TESTNET',
        mainnet: 'PUBLIC',
        futurenet: 'FUTURENET',
      }
      const expectedNetwork = networkMap[selectedNetwork]
      if (walletNetwork && walletNetwork !== expectedNetwork) {
        setNetworkWarning(
          `Your wallet is on ${walletNetwork}, but this contract is on ${selectedNetwork.toUpperCase()}`
        )
      } else {
        setNetworkWarning(null)
      }
    } catch {
      setNetworkWarning(null)
    }
  }

  const duplicateRuleIndices = useMemo(() => {
    const seen = new Map<string, number>()
    const duplicates = new Set<number>()
    rules.forEach((rule, index) => {
      const signature = ruleSignature(rule)
      if (seen.has(signature)) duplicates.add(index)
      else seen.set(signature, index)
    })
    return duplicates
  }, [rules])

  function jumpToRule(index: number) {
    setReviewing(false)
    setTimeout(() => {
      const row = ruleRowRefs.current[index]
      if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' })
        row.focus?.()
      } else {
        ruleSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }, 0)
  }

  function buildReviewedRecord(): WatchedContract {
    const now = Date.now()
    return {
      id: crypto.randomUUID(),
      label: label.trim(),
      group: group.trim() || undefined,
      tags: tags.length > 0 ? tags : undefined,
      contract_id: contractId.trim(),
      network,
      rules: rules.map((rule) => ({ ...rule })),
      webhook_url: webhookUrl.trim(),
      fallback_webhook_url: fallbackWebhookUrl.trim() || undefined,
      webhook_secret: webhookSecret.trim() || undefined,
      created_at: now,
      updated_at: now,
    }
  }

  function handleReview() {
    const e = validate()
    const blocking: string[] = []
    if (Object.keys(e).length > 0) {
      setErrors(e)
      Object.values(e).forEach((message) => {
        if (message) blocking.push(message)
      })
    }
    if (!isConnected) {
      setErrors((prev) => ({ ...prev, wallet: 'Connect your Freighter wallet to save contracts' }))
      blocking.push('Connect your Freighter wallet to save contracts')
    }
    if (blocking.length > 0) {
      setReviewErrors(blocking)
      setReviewing(false)
      return
    }
    setReviewErrors([])
    setReviewedRecord(buildReviewedRecord())
    setReviewing(true)
  }

  async function handleSave() {
    const e = validate()
    if (Object.keys(e).length > 0) {
      setErrors(e)
      setReviewErrors(Object.values(e).filter((message): message is string => Boolean(message)))
      return
    }

    if (!isConnected) {
      setErrors({ wallet: 'Connect your Freighter wallet to save contracts' })
      setReviewErrors(['Connect your Freighter wallet to save contracts'])
      return
    }

    // Persist exactly the record that was shown on the review screen.
    const contract: WatchedContract = reviewedRecord ?? buildReviewedRecord()
    setSaving(true)
    await addContract(contract)
    writeLastRegistration(network, contract.webhook_url)
    try {
      sessionStorage.setItem(STORAGE_KEYS.LAST_CREATED_CONTRACT, contract.id)
    } catch {
      // ignore storage errors
    }
    setSaved(true)
    setToast({ message: `Contract "${contract.label}" saved successfully!`, type: 'success' })
    setTimeout(() => {
      router.push(`/contracts/${contract.id}`)
    }, 1500)
  }

  async function handleTestWebhook() {
    const trimmedWebhookUrl = webhookUrl.trim()
    if (!trimmedWebhookUrl || !isValidUrl(trimmedWebhookUrl)) {
      setErrors((e) => ({ ...e, webhook_url: 'Enter a valid URL to test' }))
      return
    }
    testAbortRef.current?.abort()
    const controller = new AbortController()
    testAbortRef.current = controller
    const trimmedContractId = contractId.trim()
    if (!trimmedContractId || !isValidContractId(trimmedContractId)) {
      setErrors((e) => ({ ...e, contract_id: 'Enter a valid contract ID before testing' }))
      return
    }
    setTestStatus('sending')
    setTestError(null)
    setTestStatusCode(null)
    setTestBodyPreview(null)
    try {
      const { status, ok, bodyPreview } = await sendTestWebhook(
        trimmedWebhookUrl,
        trimmedContractId,
        network,
        controller.signal,
        signers.length > 0 ? signers : undefined
      )
      setTestStatusCode(status)
      setTestBodyPreview(bodyPreview)
      if (ok) {
        setTestStatus('ok')
      } else {
        setTestStatus('error')
        setTestError(`Server responded with ${status}`)
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      setTestStatus('error')
      setTestError(err instanceof Error ? err.message : 'Request failed')
    }
  }

  function handleImportClick() {
    setImportSummary(null)
    setImportReportRows([])
    fileInputRef.current?.click()
  }

  function handleDownloadImportReport() {
    if (importReportRows.length === 0) return
    const csv = buildImportReportCsv(importReportRows)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `contract-import-report-${Date.now()}.csv`
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
  }

  async function handleCsvFile(file: File) {
    if (!isConnected) {
      setErrors((prev) => ({ ...prev, wallet: 'Connect your Freighter wallet to import contracts' }))
      return
    }
    setImporting(true)
    setImportSummary(null)
    setImportReportRows([])
    try {
      const text = await file.text()
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
      const rowErrors: ImportRowError[] = []
      const reportRows: ImportReportRow[] = []
      let imported = 0
      let skipped = 0

      if (lines.length === 0) {
        setImportSummary({ imported: 0, skipped: 0, errors: [{ line: 0, message: 'CSV file is empty' }] })
        setImportReportRows([
          {
            row: 0,
            identifier: '',
            field: 'file',
            reason: 'CSV file is empty',
            suggestedFix: 'Provide a CSV file with a header row and at least one contract row',
          },
        ])
        return
      }

      const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase())
      const hasHeader = CSV_HEADER.every((col) => header.includes(col))
      const colIndex: Record<string, number> = {}
      if (hasHeader) {
        CSV_HEADER.forEach((col) => { colIndex[col] = header.indexOf(col) })
      } else {
        CSV_HEADER.forEach((col, i) => { colIndex[col] = i })
      }

      const existing = getContracts()
      const seen = new Set(existing.map((c) => `${c.contract_id}:${c.network}`))
      const dataLines = hasHeader ? lines.slice(1) : lines

      dataLines.forEach((line, idx) => {
        const lineNumber = hasHeader ? idx + 2 : idx + 1
        const cells = parseCsvLine(line)
        const get = (col: string) => (cells[colIndex[col]] ?? '').trim()
        const rowContractId = get('contract_id')
        const rowLabel = get('label')
        const rowNetwork = get('network').toLowerCase()
        const rowWebhookUrl = get('webhook_url')

        const rowIssues: string[] = []
        const rowReportIssues: Array<{ field: string; reason: string; suggestedFix: string }> = []
        if (!rowContractId) {
          rowIssues.push('contract_id is required')
          rowReportIssues.push({
            field: 'contract_id',
            reason: 'contract_id is required',
            suggestedFix: 'Provide a Soroban contract address starting with C (56 chars)',
          })
        } else if (!isValidContractId(rowContractId)) {
          rowIssues.push('invalid contract_id')
          rowReportIssues.push({
            field: 'contract_id',
            reason: 'invalid contract_id',
            suggestedFix: 'Use a valid Soroban contract address starting with C (56 chars)',
          })
        }
        if (!rowLabel) {
          rowIssues.push('label is required')
          rowReportIssues.push({
            field: 'label',
            reason: 'label is required',
            suggestedFix: 'Add a short human-readable label for the contract',
          })
        }
        if (!rowNetwork) {
          rowIssues.push('network is required')
          rowReportIssues.push({
            field: 'network',
            reason: 'network is required',
            suggestedFix: `Use one of: ${VALID_NETWORKS.join(', ')}`,
          })
        } else if (!VALID_NETWORKS.includes(rowNetwork as Network)) {
          rowIssues.push(`invalid network "${rowNetwork}"`)
          rowReportIssues.push({
            field: 'network',
            reason: `invalid network "${rowNetwork}"`,
            suggestedFix: `Use one of: ${VALID_NETWORKS.join(', ')}`,
          })
        }
        if (!rowWebhookUrl) {
          rowIssues.push('webhook_url is required')
          rowReportIssues.push({
            field: 'webhook_url',
            reason: 'webhook_url is required',
            suggestedFix: 'Provide an http(s) webhook URL',
          })
        } else if (!isValidUrl(rowWebhookUrl)) {
          rowIssues.push('invalid webhook_url')
          rowReportIssues.push({
            field: 'webhook_url',
            reason: 'invalid webhook_url',
            suggestedFix: 'Use a valid http:// or https:// URL',
          })
        }

        if (rowIssues.length === 0) {
          const key = `${rowContractId}:${rowNetwork}`
          if (seen.has(key)) {
            rowIssues.push('duplicate contract already registered')
            rowReportIssues.push({
              field: 'contract_id',
              reason: 'duplicate contract already registered',
              suggestedFix: 'Remove the duplicate row or change the network',
            })
          }
        }

        if (rowIssues.length > 0) {
          skipped++
          rowErrors.push({ line: lineNumber, message: rowIssues.join('; ') })
          const identifier = sanitizeReportValue('contract_id', rowContractId || rowLabel)
          rowReportIssues.forEach((issue) => {
            reportRows.push({
              row: lineNumber,
              identifier,
              field: issue.field,
              reason: sanitizeReportValue(issue.field, issue.reason),
              suggestedFix: issue.suggestedFix,
            })
          })
          return
        }

        const contract: WatchedContract = {
          id: crypto.randomUUID(),
          label: rowLabel,
          contract_id: rowContractId,
          network: rowNetwork as Network,
          rules: [],
          webhook_url: rowWebhookUrl,
          created_at: Date.now(),
          updated_at: Date.now(),
        }
        saveContract(contract)
        seen.add(`${rowContractId}:${rowNetwork}`)
        imported++
      })

      setImportSummary({ imported, skipped, errors: rowErrors })
      setImportReportRows(reportRows)
      // Shared with the contracts list page so both entry points apply the
      // same validation and duplicate detection (issue #559).
      const result = importContractsFromCsv(text)
      const { imported, skipped } = result
      setImportSummary(result)
      setToast({
        message: `${imported} contract${imported === 1 ? '' : 's'} imported, ${skipped} skipped`,
        type: skipped > 0 ? 'error' : 'success',
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to read CSV file'
      setImportSummary({
        imported: 0,
        skipped: 0,
        errors: [{ line: 0, message }],
      })
      setImportReportRows([
        {
          row: 0,
          identifier: '',
          field: 'file',
          reason: message,
          suggestedFix: 'Check the file encoding and CSV formatting, then re-import',
        },
      ])
    } finally {
      setImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <ConfirmDialog
        open={showLeaveConfirm}
        title="Discard unsaved changes?"
        message="You have unsaved input on this form. Leaving now will lose your changes, including any alert rules."
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onConfirm={handleLeaveConfirm}
        onCancel={handleLeaveCancel}
      />
      <div className="max-w-2xl mx-auto space-y-8">
      <nav aria-label="Breadcrumb">
        <ol className="flex items-center gap-2 text-sm text-zinc-500">
          <li>
            <Link href="/contracts" className="hover:text-zinc-300 transition-colors">
              Contracts
            </Link>
          </li>
          <li aria-hidden="true" className="text-zinc-600">/</li>
          <li aria-current="page" className="text-zinc-300">New</li>
        </ol>
      </nav>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 data-tour-new-contract-form className="text-2xl font-bold text-zinc-100">Add Contract</h1>
          <p className="text-sm text-zinc-500 mt-1">Register a Soroban contract to monitor</p>
        </div>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            aria-label="Import contracts from CSV"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void handleCsvFile(file)
            }}
          />
          <Button
            onClick={handleImportClick}
            disabled={importing}
            variant="secondary"
            size="lg"
            className="whitespace-nowrap"
          >
            {importing ? 'Importing…' : 'Import CSV'}
          </Button>
        </div>
      </div>

      {importSummary && (
        <div className="rounded-lg border border-zinc-700 bg-zinc-900 p-4 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm text-zinc-200">
              {buildImportReportSummary(importSummary.imported, importSummary.skipped, importSummary.errors.length)}
            </p>
            {importReportRows.length > 0 && (
              <Button
                onClick={handleDownloadImportReport}
                variant="secondary"
                size="sm"
                className="whitespace-nowrap"
              >
                Download errors
              </Button>
            )}
          </div>
          {importSummary.errors.length > 0 && (
            <ul className="space-y-1">
              {importSummary.errors.map((error, index) => (
                <li key={index} className="text-xs text-red-400">
                  {error.line > 0 ? `Row ${error.line}: ` : ''}{error.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {draftRestored && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-4 py-3">
          <p className="text-sm text-indigo-300">Draft restored</p>
          <button
            type="button"
            onClick={handleDiscardDraft}
            className="text-sm font-medium text-indigo-300 hover:text-indigo-200 underline underline-offset-2 transition-colors"
          >
            Discard
          </button>
        </div>
      )}

      <div className="space-y-5">
        {/* Label */}
        <div>
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">Label</label>
          <input
            type="text"
            placeholder="e.g. My DEX Contract"
            value={label}
            onChange={(e) => { setLabel(e.target.value); setErrors((prev) => ({ ...prev, label: undefined })) }}
            maxLength={100}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
          />
          <div className="flex justify-between items-start mt-1">
            <div>
              {errors.label && <p className="text-xs text-red-400">{errors.label}</p>}
            </div>
            <p className="text-xs text-zinc-500">{label.length}/100</p>
          </div>
        </div>

        {/* Group */}
        <div>
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">Group (Optional)</label>
          <input
            type="text"
            list="contract-group-options"
            placeholder="e.g. Production"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            maxLength={50}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
          />
          <datalist id="contract-group-options">
            {existingGroups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
          <p className="mt-1.5 text-xs text-zinc-400">Organise contracts into named groups. Existing groups are suggested.</p>
        </div>

        {/* Tags */}
        <div>
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">Tags <span className="text-zinc-500 font-normal">(Optional)</span></label>
          <div className="flex flex-wrap gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 focus-within:border-indigo-500 transition-colors min-h-[42px]">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-600/20 px-2 py-0.5 text-xs font-medium text-indigo-300 ring-1 ring-indigo-500/30"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="text-indigo-400 hover:text-indigo-200 transition-colors"
                >
                  ×
                </button>
              </span>
            ))}
            <input
              type="text"
              placeholder={tags.length === 0 ? 'Type a tag and press Enter' : ''}
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleTagKeyDown}
              className="flex-1 min-w-[120px] bg-transparent text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none"
            />
          </div>
          <p className="mt-1.5 text-xs text-zinc-400">Press Enter or comma to add a tag. Backspace removes the last tag.</p>
        </div>

        {/* Contract ID */}
        <div>
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">Contract ID</label>
          <input
            type="text"
            placeholder="CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
            value={contractId}
            onChange={(e) => { setContractId(e.target.value); setErrors((prev) => ({ ...prev, contract_id: undefined })); setContractCheck('idle') }}
            onBlur={(e) => runContractCheck(e.target.value, network)}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
          />
          <p className="mt-1.5 text-xs text-zinc-400">Soroban contract addresses start with <span className="font-mono">C</span> and are 56 characters long</p>
          {contractCheck === 'checking' && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-400">
              <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-zinc-600 border-t-zinc-300" aria-hidden="true" />
              Checking…
            </p>
          )}
          {contractCheck === 'found' && <p className="mt-1 text-xs text-emerald-400">Contract found</p>}
          {contractCheck === 'not_found' && (
            <p className="mt-1 text-xs text-amber-400">Not found on {network.charAt(0).toUpperCase() + network.slice(1)} — you can still save</p>
          )}
          {contractCheck === 'error' && <p className="mt-1 text-xs text-zinc-500">Could not verify (RPC unavailable)</p>}
          {offline && <p className="mt-1 text-xs text-amber-400">Offline — on-chain check paused. You can still save locally.</p>}
          {errors.contract_id && <p className="mt-1 text-xs text-red-400">{errors.contract_id}</p>}
        </div>

        {/* Network */}
        <div>
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">Network</label>
          <select
            value={network}
            onChange={(e) => {
              const newNetwork = e.target.value as Network
              setNetwork(newNetwork); setPrefilled((prev) => ({ ...prev, network: false }))
              checkNetworkMismatch(newNetwork)
            }}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500 transition-colors"
          >
            <option value="testnet">Testnet</option>
            <option value="mainnet">Mainnet</option>
            <option value="futurenet">Futurenet</option>
          </select>
          {prefilled.network && <PrefillNote onClear={() => clearPrefill('network')} />}
          {networkWarning && (
            <p className="mt-2 text-sm text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded px-3 py-2">
              ⚠️ {networkWarning}
            </p>
          )}
        </div>

        {/* Webhook URL */}
        <div>
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">Webhook URL</label>
          <div className="flex gap-2">
            <input
              type="url"
              placeholder="https://your-server.com/webhook"
              value={webhookUrl}
              onChange={(e) => {              setWebhookUrl(e.target.value); setPrefilled((prev) => ({ ...prev, webhook: false })); setErrors((prev) => ({ ...prev, webhook_url: undefined })); setTestStatus('idle'); setTestStatusCode(null) }}
              onBlur={() => {
                // Check the format as soon as the field loses focus (#656)
                const url = webhookUrl.trim()
                if (url && !isValidUrl(url)) setErrors((prev) => ({ ...prev, webhook_url: 'Must be a valid http/https URL' }))
              }}
              className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
            />
            <Button
              onClick={handleTestWebhook}
              loading={testStatus === 'sending'}
              variant="secondary"
              size="lg"
              className="whitespace-nowrap"
            >
              {testStatus === 'sending' ? 'Sending…' : testStatus === 'ok' ? `${testStatusCode} OK` : testStatus === 'error' ? `${testStatusCode ?? 'ERR'} Failed` : 'Test'}
            </Button>
          </div>
          <p className="mt-1.5 text-xs text-zinc-400">HTTP and HTTPS are supported. Example: <span className="font-mono">https://api.example.com/alerts</span></p>
          {prefilled.webhook && <PrefillNote onClear={() => clearPrefill('webhook')} />}
          {errors.webhook_url && <p className="mt-1 text-xs text-red-400">{errors.webhook_url}</p>}
          {testStatus === 'error' && testError && <p className="mt-1 text-xs text-red-400">{testError}</p>}
          {testStatus === 'ok' && <p className="mt-1 text-xs text-emerald-400">Test payload delivered — {testStatusCode} received</p>}
          {(testStatus === 'ok' || testStatus === 'error') && testBodyPreview && (
            <div className="mt-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2">
              <p className="text-xs text-zinc-500 mb-1">
                Response {testStatusCode !== null && <span className="font-mono">({testStatusCode})</span>}
              </p>
              <pre className="text-xs text-zinc-400 whitespace-pre-wrap break-all font-mono">{testBodyPreview}</pre>
            </div>
          )}
        </div>

        {/* Fallback Webhook URL */}
        <div>
          <label htmlFor="fallback-webhook-url" className="block text-sm font-medium text-zinc-300 mb-1.5">
            Fallback Webhook <span className="text-zinc-500 font-normal">(optional)</span>
          </label>
          <input
            id="fallback-webhook-url"
            type="url"
            placeholder="https://your-backup-server.com/webhook"
            value={fallbackWebhookUrl}
            onChange={(event) => {
              setFallbackWebhookUrl(event.target.value)
              setErrors((prev) => ({ ...prev, fallback_webhook_url: undefined }))
            }}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
          />
          <p className="mt-1.5 text-xs text-zinc-400">Used as an escalation endpoint if the primary webhook fails after retries.</p>
          {errors.fallback_webhook_url && <p className="mt-1 text-xs text-red-400">{errors.fallback_webhook_url}</p>}
        </div>

        {/* Webhook Secret */}
        <div>
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">Webhook Secret (Optional)</label>
          <div className="flex gap-2">
            <input
              type={showSecret ? 'text' : 'password'}
              placeholder="Your HMAC secret key"
              value={webhookSecret}
              onChange={(e) => { setWebhookSecret(e.target.value); setErrors((prev) => ({ ...prev, webhook_secret: undefined })) }}
              className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
            />
            <button
              type="button"
              onClick={() => setShowSecret(!showSecret)}
              className="px-3 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors whitespace-nowrap"
            >
              {showSecret ? 'Hide' : 'Show'}
            </button>
          </div>
          <p className="mt-1.5 text-xs text-zinc-400">Used to sign payloads with HMAC-SHA256. Receivers can verify the X-TxWatch-Signature header.</p>
        </div>

        {/* Additional Signers */}
        <div>
          <label htmlFor="additional-signer" className="block text-sm font-medium text-zinc-300 mb-1.5">
            Additional Signers <span className="text-zinc-500 font-normal">(optional)</span>
          </label>
          <div className="flex gap-2">
            <input
              id="additional-signer"
              type="text"
              placeholder="G…"
              value={signerInput}
              onChange={(event) => setSignerInput(event.target.value)}
              className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
            />
            <Button onClick={addSigner} variant="secondary" size="lg" className="whitespace-nowrap">
              Add signer
            </Button>
          </div>
          {signers.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {signers.map((signer) => (
                <li
                  key={signer}
                  className="flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-800/60 px-3 py-1 text-xs font-mono text-zinc-300"
                >
                  <span>{signer}</span>
                  <button
                    type="button"
                    onClick={() => removeSigner(signer)}
                    className="text-zinc-500 hover:text-red-400 transition-colors"
                    aria-label={`Remove signer ${signer}`}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          {errors.signers && <p className="mt-1 text-xs text-red-400">{errors.signers}</p>}
        </div>

        {/* Alert Rules */}
        <div ref={ruleSectionRef}>
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">Alert Rules</label>
          <RuleBuilder
            rules={rules}
            onChange={setRules}
            contractId={contractId.trim() || undefined}
            network={network}
          />
          {rules.length > 0 && (
            <ul className="mt-2 space-y-1">
              {rules.map((rule, index) => (
                <li
                  key={index}
                  ref={(el) => { ruleRowRefs.current[index] = el }}
                  tabIndex={-1}
                  className="flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-xs text-zinc-400"
                >
                  <span>
                    <span className="font-medium text-zinc-300">Rule {index + 1}</span>
                    {' · '}
                    {String((rule as unknown as Record<string, unknown>).type ?? 'unknown')}
                    {' · '}
                    {describeRuleParams(rule)}
                  </span>
                  {duplicateRuleIndices.has(index) && (
                    <span className="text-amber-400">Duplicate of an earlier rule</span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {errors.rules && <p className="mt-1 text-xs text-red-400">{errors.rules}</p>}
        </div>

        {/* Wallet Connection */}
        <div>
          <label className="block text-sm font-medium text-zinc-300 mb-1.5">Wallet</label>
          <FreighterConnect onConnect={handleWalletConnect} />
        </div>

        {errors.wallet && (
          <p className="text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3">
            {errors.wallet}
          </p>
        )}

        {reviewErrors.length > 0 && !reviewing && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-400 space-y-1"
          >
            <p className="font-medium">Fix these issues before continuing:</p>
            <ul className="list-disc pl-5 space-y-0.5">
              {reviewErrors.map((message, index) => (
                <li key={index}>{message}</li>
              ))}
            </ul>
          </div>
        )}

        {reviewing && reviewedRecord && (
          <section aria-label="Review contract" className="rounded-xl border border-zinc-700 bg-zinc-900 p-4 space-y-4 text-sm text-zinc-300">
            <h2 className="font-semibold text-zinc-100">Review before registering</h2>
            <dl className="grid gap-2 sm:grid-cols-[max-content_1fr]">
              <dt className="text-zinc-500">Label</dt>
              <dd>{reviewedRecord.label}</dd>
              {reviewedRecord.group && (
                <>
                  <dt className="text-zinc-500">Group</dt>
                  <dd>{reviewedRecord.group}</dd>
                </>
              )}
              <dt className="text-zinc-500">Contract ID</dt>
              <dd className="font-mono break-all">{reviewedRecord.contract_id}</dd>
              <dt className="text-zinc-500">Network</dt>
              <dd>
                {reviewedRecord.network}
                {networkWarning ? (
                  <span className="ml-2 text-amber-400">⚠ {networkWarning}</span>
                ) : (
                  <span className="ml-2 text-emerald-400">Wallet network verified</span>
                )}
              </dd>
              <dt className="text-zinc-500">Webhook URL</dt>
              <dd className="break-all">
                {reviewedRecord.webhook_url}
                <span className="ml-2 text-emerald-400">Valid URL</span>
              </dd>
              {reviewedRecord.fallback_webhook_url && (
                <>
                  <dt className="text-zinc-500">Fallback Webhook</dt>
                  <dd className="break-all">{reviewedRecord.fallback_webhook_url}</dd>
                </>
              )}
              {reviewedRecord.webhook_secret && (
                <>
                  <dt className="text-zinc-500">Webhook Secret</dt>
                  <dd className="font-mono">{maskSecret(reviewedRecord.webhook_secret)}</dd>
                </>
              )}
              <dt className="text-zinc-500">Webhook Test</dt>
              <dd>
                {testStatus === 'ok' && (
                  <span className="text-emerald-400">Passed — {testStatusCode} received</span>
                )}
                {testStatus === 'error' && (
                  <span className="text-red-400">
                    Failed{testStatusCode !== null ? ` (${testStatusCode})` : ''}
                    {testError ? ` — ${testError}` : ''}
                  </span>
                )}
                {testStatus === 'idle' && <span className="text-zinc-500">Not tested</span>}
                {testStatus === 'sending' && <span className="text-zinc-400">Sending…</span>}
              </dd>
              {signers.length > 0 && (
                <>
                  <dt className="text-zinc-500">Signers</dt>
                  <dd className="font-mono break-all">{signers.join(', ')}</dd>
                </>
              )}
            </dl>

            <div>
              <h3 className="font-medium text-zinc-200 mb-2">
                Alert Rules ({reviewedRecord.rules.length})
              </h3>
              <ul className="space-y-1.5">
                {reviewedRecord.rules.map((rule, index) => (
                  <li
                    key={index}
                    className="flex items-start justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-zinc-200">
                        <span className="font-medium">Rule {index + 1}</span>
                        {' · '}
                        {String((rule as unknown as Record<string, unknown>).type ?? 'unknown')}
                      </p>
                      <p className="text-xs text-zinc-500 break-all">{describeRuleParams(rule)}</p>
                      {duplicateRuleIndices.has(index) && (
                        <p className="text-xs text-amber-400">Duplicate of an earlier rule</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => jumpToRule(index)}
                      className="shrink-0 text-xs font-medium text-indigo-300 hover:text-indigo-200 underline underline-offset-2 transition-colors"
                    >
                      Edit rule
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* Actions */}
        <div className="flex items-center gap-3 pt-2">
          {reviewing && (
            <Button
              onClick={() => setReviewing(false)}
              variant="ghost"
              size="lg"
            >
              Back
            </Button>
          )}
          <Button
            onClick={reviewing ? handleSave : handleReview}
            disabled={reviewing && !isConnected}
            title={reviewing && !isConnected ? 'Connect your Freighter wallet to save' : undefined}
            loading={saving}
            variant="primary"
            size="lg"
          >
            {reviewing ? (saving ? 'Saving...' : 'Confirm registration') : 'Review'}
          </Button>
          <Button
            onClick={() => requestNavigation(null)}
            variant="ghost"
            size="lg"
          >
            Cancel
          </Button>
        </div>
      </div>
      </div>
    </>
  )
}
