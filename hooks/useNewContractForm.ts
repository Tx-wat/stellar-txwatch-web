import { useState, useRef, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { getNetworkDetails } from '@stellar/freighter-api'
import { AlertRule, Network, WatchedContract } from '@/types'
import { isValidContractId, isValidUrl } from '@/lib/stellar'
import { saveContract, getContracts } from '@/lib/storage'
import { sendTestWebhook } from '@/lib/api'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import { useFreighterConnection } from '@/hooks/useFreighterConnection'

interface FormErrors {
  label?: string
  contract_id?: string
  webhook_url?: string
  rules?: string
  wallet?: string
  network?: string
}

export type ReviewStep = 'details' | 'rules' | 'review'

export interface RuleSummaryRow {
  index: number
  id: string
  type: AlertRule['type']
  description: string
  parameters: Record<string, unknown>
  duplicateOf: number | null
}

export interface ReviewRecord {
  id: string
  label: string
  contract_id: string
  network: Network
  webhook_url: string
  webhook_masked: string
  webhook_valid: boolean
  webhook_test: {
    status: 'idle' | 'sending' | 'ok' | 'error'
    statusCode: number | null
    error: string | null
  }
  network_verified: boolean
  network_warning: string | null
  wallet_connected: boolean
  wallet_public_key: string | null
  rules: RuleSummaryRow[]
  duplicate_warnings: { index: number; duplicateOf: number; message: string }[]
  created_at: number
  updated_at: number
}

function maskWebhookUrl(url: string): string {
  const trimmed = url.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    const path = parsed.pathname.length > 1 ? `${parsed.pathname.slice(0, 8)}…` : ''
    return `${parsed.protocol}//${parsed.host}${path}`
  } catch {
    return trimmed.length > 12 ? `${trimmed.slice(0, 12)}…` : trimmed
  }
}

function ruleSignature(rule: AlertRule): string {
  const params = Object.keys(rule.parameters ?? {})
    .sort()
    .map((key) => `${key}=${JSON.stringify((rule.parameters as Record<string, unknown>)[key])}`)
    .join('&')
  return `${rule.type}|${params}`
}

export function useNewContractForm() {
  const router = useRouter()
  const {
    isConnected,
    publicKey,
  } = useFreighterConnection()

  const [label, setLabel] = useState('')
  const [contractId, setContractId] = useState('')
  const [network, setNetwork] = useState<Network>('testnet')
  const [webhookUrl, setWebhookUrl] = useState('')
  const [rules, setRules] = useState<AlertRule[]>([])
  const [errors, setErrors] = useState<FormErrors>({})
  const [saving, setSaving] = useState(false)
  const [testStatus, setTestStatus] = useState<
    'idle' | 'sending' | 'ok' | 'error'
  >('idle')
  const [testError, setTestError] = useState<string | null>(null)
  const [testStatusCode, setTestStatusCode] = useState<number | null>(null)
  const [toast, setToast] = useState<
    { message: string; type: 'success' | 'error' } | null
  >(null)
  const [networkWarning, setNetworkWarning] = useState<string | null>(null)
  const [step, setStep] = useState<ReviewStep>('details')
  const [reviewedRecord, setReviewedRecord] = useState<ReviewRecord | null>(null)
  const testAbortRef = useRef<AbortController | null>(null)

  useEffect(() => () => testAbortRef.current?.abort(), [])

  function handleWalletConnect() {
    setErrors((prev) => ({ ...prev, wallet: undefined }))
  }

  function validate(): FormErrors {
    const e: FormErrors = {}
    const trimmedLabel = label.trim()
    const trimmedContractId = contractId.trim()
    const trimmedWebhookUrl = webhookUrl.trim()

    if (!trimmedLabel) e.label = 'Label is required'
    if (!trimmedContractId) e.contract_id = 'Contract ID is required'
    else if (!isValidContractId(trimmedContractId))
      e.contract_id =
        'Must be a valid Soroban contract address (starts with C, 56 chars)'
    else {
      const isDuplicate = getContracts().some(
        (c) =>
          c.contract_id === trimmedContractId && c.network === network
      )
      if (isDuplicate)
        e.contract_id = `This contract is already registered on ${network}`
    }
    if (!trimmedWebhookUrl) e.webhook_url = 'Webhook URL is required'
    else if (!isValidUrl(trimmedWebhookUrl))
      e.webhook_url = 'Must be a valid http/https URL'
    if (rules.length === 0) e.rules = 'Add at least one alert rule'
    return e
  }

  function isFormValid(): boolean {
    return (
      label.trim().length > 0 &&
      label.length <= 100 &&
      contractId.trim().length > 0 &&
      isValidContractId(contractId.trim()) &&
      webhookUrl.trim().length > 0 &&
      isValidUrl(webhookUrl.trim()) &&
      rules.length > 0 &&
      isWalletConnected()
    )
  }

  function isWalletConnected(): boolean {
    return isConnected && !!publicKey
  }

  function validateForReview(): FormErrors {
    const e = validate()
    if (!isConnected || !publicKey) {
      e.wallet = 'Connect your Freighter wallet to review and save contracts'
    }
    return e
  }

  function canAdvanceToReview(): boolean {
    return Object.keys(validateForReview()).length === 0
  }

  function buildRuleSummaries(): RuleSummaryRow[] {
    const seen = new Map<string, number>()
    return rules.map((rule, index) => {
      const signature = ruleSignature(rule)
      const duplicateOf = seen.has(signature) ? (seen.get(signature) as number) : null
      if (!seen.has(signature)) seen.set(signature, index)
      return {
        index,
        id: rule.id,
        type: rule.type,
        description: rule.description ?? '',
        parameters: { ...(rule.parameters ?? {}) },
        duplicateOf,
      }
    })
  }

  function buildDuplicateWarnings(rows: RuleSummaryRow[]) {
    return rows
      .filter((row) => row.duplicateOf !== null)
      .map((row) => ({
        index: row.index,
        duplicateOf: row.duplicateOf as number,
        message: `Rule ${row.index + 1} duplicates rule ${(row.duplicateOf as number) + 1} (${row.type})`,
      }))
  }

  function buildReviewRecord(): ReviewRecord {
    const now = Date.now()
    const rows = buildRuleSummaries()
    const trimmedWebhookUrl = webhookUrl.trim()
    return {
      id: crypto.randomUUID(),
      label: label.trim(),
      contract_id: contractId.trim(),
      network,
      webhook_url: trimmedWebhookUrl,
      webhook_masked: maskWebhookUrl(trimmedWebhookUrl),
      webhook_valid: !!trimmedWebhookUrl && isValidUrl(trimmedWebhookUrl),
      webhook_test: {
        status: testStatus,
        statusCode: testStatusCode,
        error: testError,
      },
      network_verified: !!networkWarning === false && isWalletConnected(),
      network_warning: networkWarning,
      wallet_connected: isWalletConnected(),
      wallet_public_key: publicKey ?? null,
      rules: rows,
      duplicate_warnings: buildDuplicateWarnings(rows),
      created_at: now,
      updated_at: now,
    }
  }

  const reviewRecord = useMemo<ReviewRecord>(
    () => buildReviewRecord(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [label, contractId, network, webhookUrl, rules, testStatus, testStatusCode, testError, networkWarning, isConnected, publicKey]
  )

  function goToStep(next: ReviewStep): boolean {
    if (next === 'review') {
      const e = validateForReview()
      if (Object.keys(e).length > 0) {
        setErrors(e)
        return false
      }
      setErrors({})
      setReviewedRecord(buildReviewRecord())
    }
    setStep(next)
    return true
  }

  function jumpToRule(index: number) {
    setStep('rules')
    setErrors((prev) => ({ ...prev, rules: undefined }))
    return index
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

  async function handleSave() {
    const e = validateForReview()
    if (Object.keys(e).length > 0) {
      setErrors(e)
      return
    }

    setSaving(true)
    const reviewed = reviewedRecord ?? buildReviewRecord()
    const contract: WatchedContract = {
      id: reviewed.id,
      label: reviewed.label,
      contract_id: reviewed.contract_id,
      network: reviewed.network,
      rules: rules.map((rule) => ({ ...rule, parameters: { ...(rule.parameters ?? {}) } })),
      webhook_url: reviewed.webhook_url,
      created_at: reviewed.created_at,
      updated_at: reviewed.updated_at,
    }
    saveContract(contract)
    try {
      // eslint-disable-next-line no-restricted-globals -- TODO(ADR-0001): route session draft marker through storage helper
      sessionStorage.setItem(STORAGE_KEYS.LAST_CREATED_CONTRACT, contract.id)
    } catch {
      // ignore storage errors
    }
    setToast({
      message: `Contract "${contract.label}" saved successfully!`,
      type: 'success',
    })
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
    try {
      const { status, ok } = await sendTestWebhook(trimmedWebhookUrl, trimmedContractId, network, controller.signal)
      setTestStatusCode(status)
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

  return {
    label,
    setLabel,
    contractId,
    setContractId,
    network,
    setNetwork,
    webhookUrl,
    setWebhookUrl,
    rules,
    setRules,
    errors,
    setErrors,
    saving,
    setSaving,
    testStatus,
    setTestStatus,
    testError,
    setTestError,
    testStatusCode,
    setTestStatusCode,
    toast,
    setToast,
    networkWarning,
    setNetworkWarning,
    step,
    setStep,
    reviewedRecord,
    reviewRecord,
    isConnected,
    publicKey,
    handleWalletConnect,
    validate,
    validateForReview,
    canAdvanceToReview,
    isFormValid,
    isWalletConnected,
    checkNetworkMismatch,
    goToStep,
    jumpToRule,
    handleSave,
    handleTestWebhook,
  }
}
