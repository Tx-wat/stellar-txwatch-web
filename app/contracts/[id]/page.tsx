'use client'

import { useEffect, useState, useMemo, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { WatchedContract, AlertPayload, AlertRule, Network, ContractTag } from '@/types'
import {
  getContract,
  getContracts,
  deleteContract,
  getAlerts,
  saveContract,
  restoreContract,
  addAlert,
} from '@/lib/storage'
import { isAlertSnoozed, onSnoozesChange } from '@/lib/snoozeStore'
import {
  truncateId,
  explorerContractUrl,
  explorerTxUrl,
  isValidUrl,
  getSorobanRpcUrl,
  fetchContractMetadata,
  fetchContractEvents,
  ContractMetadata,
  ContractEvent,
} from '@/lib/stellar'
import { formatDate, formatRuleSummary, formatRelativeTime } from '@/lib/format'
import { sendTestWebhook } from '@/lib/api'
import { saveWebhookTestOutcome } from '@/lib/storage'
import { useEffect, useState, useMemo, type KeyboardEvent } from 'react'
import { useRouter } from 'next/navigation'
import { WatchedContract, AlertPayload, AlertRule } from '@/types'
import { getContract, deleteContract, deleteAlerts, getAlerts, saveContract } from '@/lib/storage'
import { truncateId, explorerContractUrl, isValidUrl } from '@/lib/stellar'
import { formatDate, formatRuleSummary, formatRelativeTime } from '@/lib/format'
import { useAnalytics } from '@/hooks/useAnalytics'
import { useExplorerPreference } from '@/hooks/useExplorerPreference'
import { useToastOptional } from '@/components/ToastProvider'
import { useTimezoneOptional } from '@/components/TimezoneProvider'
import { useIsOffline } from '@/hooks/useConnectivity'
import { useContracts } from '@/hooks/useContracts'
import SyncIndicator from '@/components/SyncIndicator'
import NetworkBadge from '@/components/NetworkBadge'
import AlertRuleBadge from '@/components/AlertRuleBadge'
import CopyButton from '@/components/CopyButton'
import Button from '@/components/ui/Button'
import WebhookLog from '@/components/WebhookLog'
import ContractHeader from '@/components/ContractHeader'
import ContractExpiryBanner from '@/components/ContractExpiryBanner'
import { fetchContractInstance, fetchLatestLedger } from '@/lib/api'
import { estimateExpiryDate } from '@/lib/contractExpiry'
import ContractMetadataCards from '@/components/ContractMetadataCards'
import ActiveRulesList from '@/components/ActiveRulesList'
import EditDetailsModal from '@/components/EditDetailsModal'
import MetadataSection from '@/components/MetadataSection'
import { MAX_NOTES_LENGTH } from '@/lib/constants'
import { normalizeTags, readStoredTags, validateTags } from '@/lib/tags'
import TagsEditor from '@/components/TagsEditor'
import EditRulesModal from '@/components/EditRulesModal'
import DeleteContractModal from '@/components/DeleteContractModal'
import ClearHistoryModal from '@/components/ClearHistoryModal'
import WebhookTestHistoryPanel from '@/components/WebhookTestHistoryPanel'
import AlertChipBar from '@/components/AlertChipBar'
import {
  deriveAlertChips,
  filterAlertsByChip,
  parseChipKey,
  chipKey,
  type AlertChip,
} from '@/lib/alertChips'
import {
  getWebhookTestHistory,
  recordWebhookTestOutcome,
  pruneWebhookTestHistory,
  type WebhookTestOutcome,
} from '@/lib/webhookTestHistory'

const AlertHeatmap = dynamic(() => import('@/components/AlertHeatmap'), {
  ssr: false,
  loading: () => <div className="h-40 rounded-xl border border-zinc-800 bg-zinc-900/40 animate-pulse" aria-hidden="true" />,
})
import ContractDetailLoading from './loading'
import ContractDetailErrorBoundary from '@/components/ContractDetailErrorBoundary'

const LEDGERS_PER_DAY = 17280

/** Estimate when a contract instance will be archived from its TTL ledger. */
function estimateExpiryDate(liveUntilLedgerSeq: number, latestLedger?: number): Date {
  const currentLedger = latestLedger ?? liveUntilLedgerSeq
  const remainingLedgers = Math.max(0, liveUntilLedgerSeq - currentLedger)
  return new Date(Date.now() + (remainingLedgers / LEDGERS_PER_DAY) * 24 * 60 * 60 * 1000)
}

interface InstanceTtl {
  liveUntilLedgerSeq: number
  latestLedger?: number
}

/** Read the instance TTL directly from Soroban RPC, tolerating test fixtures. */
async function fetchContractInstance(
  network: Network,
  contractId: string
): Promise<InstanceTtl> {
  const res = await fetch(getSorobanRpcUrl(network), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getLedgerEntries',
      params: {
        keys: [
          {
            type: 'contractData',
            contract: contractId,
            key: 'instance',
            durability: 'persistent',
          },
        ],
      },
    }),
  })
  if (!res.ok) throw new Error(`Soroban RPC HTTP ${res.status}`)

  interface TtlPayload {
    entries?: Array<{ liveUntilLedgerSeq?: number | string } | null>
    latestLedger?: number | string
    liveUntilLedgerSeq?: number | string
  }
  const body = await res.json() as TtlPayload & { result?: TtlPayload }
  const result: TtlPayload = body.result ?? body
  const entry = result.entries?.find((value) => value != null)
  const rawSeq = entry?.liveUntilLedgerSeq ?? result.liveUntilLedgerSeq
  if (rawSeq === undefined) throw new Error('Contract instance entry not found')

  return {
    liveUntilLedgerSeq: Number(rawSeq),
    latestLedger:
      result.latestLedger !== undefined ? Number(result.latestLedger) : undefined,
  }
}


function ContractDetailPage({ params }: { params: { id: string } }) {
  const router = useRouter()
  const { trackEvent } = useAnalytics()
  const toast = useToastOptional()
  const addToast = toast?.addToast ?? (() => {})
  const timezone = useTimezoneOptional()
  const offline = useIsOffline()
  const mode = timezone?.mode ?? 'local'
  const toggleMode = timezone?.toggleMode ?? (() => {})
  const tzFormatDate = timezone?.formatDate ?? formatDate
  const isoString = timezone?.isoString ?? ((timestamp: number) => new Date(timestamp).toISOString())
  const explorer = useExplorerPreference()
  const { syncStatus, lastSyncedAt } = useContracts()

  const [contract, setContract] = useState<WatchedContract | null>(null)
  const [alerts, setAlerts] = useState<AlertPayload[]>([])
  const [contractNotFound, setContractNotFound] = useState(false)

  const [showDelete, setShowDelete] = useState(false)
  const [showClearHistory, setShowClearHistory] = useState(false)
  const [showEditDetails, setShowEditDetails] = useState(false)
  const [showEditRules, setShowEditRules] = useState(false)
  const [editedRules, setEditedRules] = useState<AlertRule[]>([])
  const [searchHash, setSearchHash] = useState('')
  const [deleteConfirmText, setDeleteConfirmText] = useState('')

  interface UndoToast {
    contract: WatchedContract
    alerts: AlertPayload[]
  }
  const [undoToast, setUndoToast] = useState<UndoToast | null>(null)


  // Tab navigation (issue #629/#779): Overview / Alert Rules / Webhook History.
  // Active tab is driven by the `?tab=` query param so deep links and
  // back/forward navigation work. Invalid values fall back to "overview".
  const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'rules', label: 'Alert Rules' },
    { id: 'webhooks', label: 'Webhook History' },
    { id: 'activity', label: 'Activity' },
  ] as const
  type TabId = (typeof TABS)[number]['id']
  const TAB_IDS = TABS.map((t) => t.id) as readonly string[]
  const isTabId = (value: string | null): value is TabId =>
    !!value && TAB_IDS.includes(value)

  const pathname = usePathname()
  const searchParams = useSearchParams()
  const tabParam = searchParams.get('tab')
  const activeTab: TabId = isTabId(tabParam) ? tabParam : 'overview'

  function selectTab(id: TabId, mode: 'push' | 'replace' = 'push') {
    const params = new URLSearchParams(searchParams.toString())
    if (id === 'overview') {
      params.delete('tab')
    } else {
      params.set('tab', id)
    }
    const qs = params.toString()
    const href = qs ? `${pathname}?${qs}` : pathname
    if (mode === 'replace') {
      router.replace(href, { scroll: false })
    } else {
      router.push(href, { scroll: false })
    }
  }

  function handleTabKeyDown(e: KeyboardEvent, index: number) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    let nextIndex = index
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length
    if (e.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length
    if (e.key === 'Home') nextIndex = 0
    if (e.key === 'End') nextIndex = TABS.length - 1
    selectTab(TABS[nextIndex].id)
    const nextTabEl = document.getElementById(`contract-tab-${TABS[nextIndex].id}`)
    nextTabEl?.focus()
  }
   
  // Metadata editing state
  const [showEditMetadata, setShowEditMetadata] = useState(false)
  const [editedLabel, setEditedLabel] = useState('')
  const [editedWebhookUrl, setEditedWebhookUrl] = useState('')
  const [editedFallbackWebhookUrl, setEditedFallbackWebhookUrl] = useState('')
  const [editedWebhookSecret, setEditedWebhookSecret] = useState('')
  const [editedSecretMode, setEditedSecretMode] = useState<WebhookSecretMode>('plaintext')
  const [secretRotated, setSecretRotated] = useState(false)
  const [editedNotes, setEditedNotes] = useState('')
  const [editedTags, setEditedTags] = useState<ContractTag[]>([])
  const [tagsAttempted, setTagsAttempted] = useState(false)
  const [showWebhookSecret, setShowWebhookSecret] = useState(false)
  const [secretVisible, setSecretVisible] = useState(false)
  const [metadataError, setMetadataError] = useState<string | null>(null)

  // Inline webhook URL edit state (Issue #618)
  const [editingWebhook, setEditingWebhook] = useState(false)
  const [inlineWebhookUrl, setInlineWebhookUrl] = useState('')
  const [inlineWebhookError, setInlineWebhookError] = useState<string | null>(null)
  const [webhookSaving, setWebhookSaving] = useState(false)
  const [relativeCreatedAt, setRelativeCreatedAt] = useState<string>('')

  useEffect(() => {
    if (!contract?.created_at) return
    const update = () => setRelativeCreatedAt(formatRelativeTime(contract.created_at))
    update()
    const interval = setInterval(update, 30000)
    return () => clearInterval(interval)
  }, [contract?.created_at])


  // Explorer preference
  const [explorer, setExplorer] = useState<ExplorerId>('stellar-expert')

  useEffect(() => {
    setExplorer(getSettings().explorer as ExplorerId)
    return onSettingsChange(() => {
      setExplorer(getSettings().explorer as ExplorerId)
    })
  }, [])

  // Contract instance TTL state
  const [liveUntilLedgerSeq, setLiveUntilLedgerSeq] = useState<number | null>(null)
  const [expiryDate, setExpiryDate] = useState<Date | null>(null)
  const [currentLedger, setCurrentLedger] = useState<number | null>(null)
  const [ttlLoading, setTtlLoading] = useState(false)
  const [ttlError, setTtlError] = useState<string | null>(null)

  // On-chain metadata state
  const [chainMetadata, setChainMetadata] = useState<ContractMetadata | null>(null)
  const [chainMetadataLoading, setChainMetadataLoading] = useState(true)
  const [chainMetadataError, setChainMetadataError] = useState(false)

  // Recent events state
  const [events, setEvents] = useState<ContractEvent[]>([])
  const [eventsLoading, setEventsLoading] = useState(true)
  const [eventsError, setEventsError] = useState(false)

  useEffect(() => {
    if (!undoToast) return
    const timer = setTimeout(() => setUndoToast(null), 8000)
    return () => clearTimeout(timer)
  }, [undoToast])

  // Test webhook state (#424)
  const [testStatus, setTestStatus] = useState<'idle' | 'sending' | 'ok' | 'error'>('idle')
  const [testError, setTestError] = useState<string | null>(null)
  const [testStatusCode, setTestStatusCode] = useState<number | null>(null)
  const [testLatency, setTestLatency] = useState<number | null>(null)
  const testAbortRef = useRef<AbortController | null>(null)
  const [testHistory, setTestHistory] = useState<WebhookTestOutcome[]>([])

  useEffect(() => {
    // Maintenance pass: cap stored test history and drop history for deleted contracts (#824)
    pruneWebhookTestHistory(getContracts().map((stored) => stored.contract_id))
    const c = getContract(params.id)
    if (!c) {
      setContractNotFound(true)
      return
    }
    setContract(c)
    setAlerts(getAlerts(params.id))
    setChangeLog(getChangeLog())
    recordView(params.id)
  }, [params.id, recordView])

  // Configuration edits and alerts merged into one newest-first timeline (#832).
  const [changeLog, setChangeLog] = useState<ContractChange[]>([])
  const timeline = useMemo(
    () => buildTimeline(alerts, changeLog, params.id),
    [alerts, changeLog, params.id]
  )

  function logChange(kind: ContractChangeKind, summary: string) {
    recordContractChange(params.id, kind, summary)
    setChangeLog(getChangeLog())
  }

  const [snoozeTick, setSnoozeTick] = useState(0)
  useEffect(() => {
    return onSnoozesChange(() => setSnoozeTick((v) => v + 1))
  }, [])
  useEffect(() => {
    const t = window.setInterval(() => setSnoozeTick((v) => v + 1), 15000)
    return () => window.clearInterval(t)
  }, [])

  const filteredAlerts = useMemo(() => {
    void snoozeTick
    const now = Date.now()
    const visible = alerts.filter((a) => !isAlertSnoozed(a, now))
    if (!searchHash) return visible
    const searchLower = searchHash.toLowerCase()
    return visible.filter(a => a.transaction_hash.toLowerCase().includes(searchLower))
  }, [alerts, searchHash, snoozeTick])

  useEffect(() => {
    if (!contract) return
    let cancelled = false
    setTtlLoading(true)
    setTtlError(null)
    // The latest ledger is best-effort: without it we still show the TTL but no banner.
    Promise.all([
      fetchContractInstance(contract.contract_id, contract.network),
      fetchLatestLedger(contract.network).catch(() => null),
    ])
      .then(([instance, latest]) => {
        if (cancelled) return
        setLiveUntilLedgerSeq(instance.liveUntilLedgerSeq)
        setCurrentLedger(latest)
        setExpiryDate(
          latest === null ? null : estimateExpiryDate(instance.liveUntilLedgerSeq, latest)
        )
        setExpiryDate(estimateExpiryDate(instance.liveUntilLedgerSeq, instance.latestLedger))
      })
      .catch(() => {
        if (!cancelled) setTtlError('Unable to load instance TTL')
      })
      .finally(() => {
        if (!cancelled) setTtlLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [contract])

  const daysToExpiry = expiryDate
    ? Math.floor((expiryDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null
  const expirySeverity: 'red' | 'amber' | null =
    daysToExpiry === null ? null : daysToExpiry < 7 ? 'red' : daysToExpiry < 30 ? 'amber' : null

  useEffect(() => {
    if (!contract) return
    let cancelled = false
    setChainMetadataLoading(true)
    setChainMetadataError(false)
    fetchContractMetadata(contract.network, contract.contract_id)
      .then((meta) => {
        if (cancelled) return
        setChainMetadata(meta)
        setChainMetadataLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setChainMetadataError(true)
        setChainMetadataLoading(false)
      })
    return () => { cancelled = true }
  }, [contract?.network, contract?.contract_id])

  useEffect(() => {
    if (!contract) return
    let cancelled = false
    setEventsLoading(true)
    setEventsError(false)
    fetchContractEvents(contract.network, contract.contract_id)
      .then((evts) => {
        if (cancelled) return
        setEvents(evts)
        setEventsLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setEventsError(true)
        setEventsLoading(false)
      })
    return () => { cancelled = true }
  }, [contract?.network, contract?.contract_id])

  function refreshEvents() {
    if (!contract) return
    setEventsLoading(true)
    setEventsError(false)
    fetchContractEvents(contract.network, contract.contract_id)
      .then((evts) => {
        setEvents(evts)
        setEventsLoading(false)
      })
      .catch(() => {
        setEventsError(true)
        setEventsLoading(false)
      })
  }

  // Clean up test controller on unmount
  useEffect(() => {
    return () => { testAbortRef.current?.abort() }
  }, [])

  // Update title when contract label changes (e.g. after metadata edit)
  useEffect(() => {
    if (contract) {
      document.title = `${contract.label} · TxWatch`
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contract?.label])

  useEffect(() => {
    if (!contract) return
    setTestHistory(getWebhookTestHistory(contract.contract_id))
  }, [contract])

  function saveTestOutcome(outcome: WebhookTestOutcome) {
    if (!contract) return
    setTestHistory(recordWebhookTestOutcome(contract.contract_id, outcome))
  }

  async function handleTestWebhook() {
    if (!contract) return
    testAbortRef.current?.abort()
    const controller = new AbortController()
    testAbortRef.current = controller
    setTestStatus('sending')
    setTestError(null)
    setTestStatusCode(null)
    setTestLatency(null)
    const start = performance.now()
    try {
      const { status, ok, bodyPreview } = await sendTestWebhook(
        contract.webhook_url,
        contract.contract_id,
        contract.network,
        controller.signal
      )
      const elapsed = Math.round(performance.now() - start)
      setTestLatency(elapsed)
      setTestStatusCode(status)
      saveTestOutcome({ at: Date.now(), ok, status, latencyMs: elapsed, bodyPreview })
      if (ok) {
        setTestStatus('ok')
        addToast('Test webhook delivered successfully', 'success')
      } else {
        setTestStatus('error')
        setTestError(`Server responded with ${status}`)
        addToast(`Test webhook failed: ${status}`, 'error')
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      const elapsed = Math.round(performance.now() - start)
      setTestLatency(elapsed)
      setTestStatus('error')
      setTestError(err instanceof Error ? err.message : 'Request failed')
      saveTestOutcome({
        at: Date.now(),
        ok: false,
        status: null,
        latencyMs: elapsed,
        bodyPreview: '',
        error: err instanceof Error ? err.message : 'Request failed',
      })
      addToast(`Test webhook failed: ${err instanceof Error ? err.message : 'Request failed'}`, 'error')
    }
  }

  // Alerts are keyed by the on-chain contract ID, not the route ID (#661)
  function handleClearHistory() {
    deleteAlerts(contract!.contract_id)
    setAlerts(getAlerts(contract!.contract_id))
    setShowClearHistory(false)
  }

  function handleDelete() {
    const deletedContract = contract!
    const deletedAlerts = alerts
    deleteContract(params.id)
    setShowDelete(false)
    setUndoToast({ contract: deletedContract, alerts: deletedAlerts })
    router.push('/contracts')
  }

  function handleUndoDelete() {
    if (!undoToast) return
    restoreContract(undoToast.contract)
    undoToast.alerts.forEach((alert) => addAlert(alert))
    setUndoToast(null)
    addToast('Contract restored', 'success')
  }

  function handleToggleEnabled() {
    if (!contract) return
    const updated = { ...contract, enabled: contract.enabled === false, updated_at: Date.now() }
    saveContract(updated)
    setContract(updated)
    addToast(updated.enabled ? 'Alerts resumed' : 'Alerts paused', 'success')
  }

  function handleDuplicate() {
    if (!contract) return
    const now = Date.now()
    const copy: WatchedContract = {
      ...contract,
      id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      label: `${contract.label} (copy)`,
      created_at: now,
      updated_at: now,
    }
    saveContract(copy)
    addToast('Contract duplicated', 'success')
    router.push('/contracts')
  }

  function openEditRules() {
    setEditedRules(contract?.rules ?? [])
    setShowEditRules(true)
    trackEvent('rule_edit_opened', { contractId: params.id, ruleCount: contract?.rules.length })
  }

  function handleSaveRules(rules: AlertRule[]) {
    if (!contract) return
    const updated = { ...contract, rules, updated_at: Date.now() }
    saveContract(updated)
    setContract(updated)
    setEditedRules(rules)
    logChange('rules', `Alert rules updated (${rules.length} rule${rules.length === 1 ? '' : 's'})`)
    setShowEditRules(false)
    trackEvent('rule_edit_saved', { contractId: params.id, ruleCount: rules.length })
    addToast('Alert rules saved', 'success')
  }

  // Metadata editing functions
  function handleInlineWebhookSave() {
    const trimmed = inlineWebhookUrl.trim()
    if (trimmed && !isValidUrl(trimmed)) {
      setInlineWebhookError('Enter a valid HTTPS URL')
      return
    }
    setWebhookSaving(true)
    setInlineWebhookError(null)
    const updated = { ...contract!, webhook_url: trimmed }
    saveContract(updated)
    setContract(updated)
    logChange('webhook', 'Webhook URL changed')
    setEditingWebhook(false)
    setWebhookSaving(false)
    trackEvent('webhook_url_updated', { contractId: contract!.id })
  }

  function openEditMetadata() {    setEditedLabel(contract!.label)
    setEditedWebhookUrl(contract!.webhook_url)
    setEditedFallbackWebhookUrl(contract!.fallback_webhook_url ?? '')
    setEditedWebhookSecret(contract!.webhook_secret || '')
    setEditedSecretMode(detectSecretMode(contract!.webhook_secret))
    setSecretRotated(false)
    setEditedNotes(contract!.notes ?? '')
    setEditedTags(readStoredTags(contract!.tags))
    setTagsAttempted(false)
    setShowWebhookSecret(false)
    setMetadataError(null)
    setShowEditMetadata(true)
    trackEvent('rule_edit_opened', { contractId: params.id })
  }

  function saveMetadata() {
    const trimmedLabel = editedLabel.trim()
    const trimmedWebhookUrl = editedWebhookUrl.trim()
    const trimmedFallbackUrl = editedFallbackWebhookUrl.trim()

    if (!trimmedLabel) {
      setMetadataError('Label is required')
      return
    }
    if (trimmedLabel.length > 100) {
      setMetadataError('Label must be 100 characters or less')
      return
    }
    if (!trimmedWebhookUrl) {
      setMetadataError('Webhook URL is required')
      return
    }
    if (!isValidUrl(trimmedWebhookUrl)) {
      setMetadataError('Please enter a valid HTTP or HTTPS URL')
      return
    }
    if (trimmedFallbackUrl && !isValidUrl(trimmedFallbackUrl)) {
      setMetadataError('Fallback webhook must be a valid HTTP or HTTPS URL')
      return
    }

    const secretError = validateWebhookSecret(editedWebhookSecret, editedSecretMode)
    if (secretError) {
      setMetadataError(secretError)
      return
    }

    if (editedNotes.trim().length > MAX_NOTES_LENGTH) {
      setMetadataError(`Notes must be ${MAX_NOTES_LENGTH} characters or less`)
      return
    }

    setTagsAttempted(true)
    if (validateTags(editedTags).length > 0) {
      setMetadataError('Fix the highlighted tags before saving')
      return
    }
    const normalizedTags = normalizeTags(editedTags)

    // Save changes
    const updated: WatchedContract = {
      ...contract!,
      label: trimmedLabel,
      webhook_url: trimmedWebhookUrl,
      fallback_webhook_url: trimmedFallbackUrl || undefined,
      webhook_secret: editedWebhookSecret.trim() || undefined,
      notes: editedNotes.trim() || undefined,
      tags: normalizedTags.length > 0 ? normalizedTags : undefined,
      updated_at: Date.now(),
    }
    saveContract(updated)
    setContract(updated)
    const changedFields: string[] = []
    if (trimmedLabel !== contract!.label) changedFields.push('label')
    if (trimmedWebhookUrl !== contract!.webhook_url || trimmedFallbackUrl !== (contract!.fallback_webhook_url ?? '')) {
      changedFields.push('webhook URLs')
    }
    if ((updated.webhook_secret ?? '') !== (contract!.webhook_secret ?? '')) changedFields.push('webhook secret')
    if ((updated.notes ?? '') !== (contract!.notes ?? '')) changedFields.push('notes')
    if (JSON.stringify(normalizedTags) !== JSON.stringify(contract!.tags ?? [])) changedFields.push('tags')
    if (changedFields.length > 0) {
      const kind: ContractChangeKind = changedFields.includes('webhook secret') || changedFields.includes('webhook URLs')
        ? 'webhook'
        : 'metadata'
      logChange(kind, `Updated ${changedFields.join(', ')}`)
    }
    setShowEditMetadata(false)
    addToast('Contract details saved', 'success')
    trackEvent('rule_edit_saved', { contractId: params.id })
  }

  function hasMetadataChanges(): boolean {
    return (
      editedLabel !== contract?.label ||
      editedWebhookUrl !== contract?.webhook_url ||
      editedFallbackWebhookUrl !== (contract?.fallback_webhook_url ?? '') ||
      editedWebhookSecret !== (contract?.webhook_secret || '') ||
      editedNotes !== (contract?.notes ?? '') ||
      JSON.stringify(editedTags) !== JSON.stringify(contract?.tags ?? [])
    )
  }

  function handleCancelMetadataEdit() {
    if (hasMetadataChanges()) {
      if (confirm('You have unsaved changes. Are you sure you want to discard them?')) {
        setShowEditMetadata(false)
      }
    } else {
      setShowEditMetadata(false)
    }
  }

  if (contractNotFound) {
    notFound()
  }

  if (!contract) return <ContractDetailLoading />

  const isPaused = contract.enabled === false

  function handleToggleEnabled() {
    if (!contract) return
    const updated: WatchedContract = { ...contract, enabled: contract.enabled === false, updated_at: Date.now() }
    saveContract(updated)
    setContract(updated)
  }

  const isMainnet = contract.network === 'mainnet'
  const canDelete = !isMainnet || deleteConfirmText === contract.label

  return (
    <div className="space-y-8 max-w-4xl">
      <ContractExpiryBanner liveUntilLedgerSeq={liveUntilLedgerSeq} currentLedger={currentLedger} />

      {/* Undo Delete Toast */}
      {undoToast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-4 bg-zinc-800 border border-zinc-700 rounded-xl px-4 py-3 shadow-lg">
          <p className="text-sm text-zinc-300">
            Deleted <span className="text-zinc-100 font-medium">{undoToast.contract.label}</span>
          </p>
          <button
            onClick={handleUndoDelete}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
          >
            Undo
          </button>
          <button
            onClick={() => setUndoToast(null)}
            className="text-zinc-500 hover:text-zinc-300 transition-colors"
            aria-label="Dismiss"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={() => router.push('/contracts')}
              className="inline-flex items-center gap-1 text-sm text-zinc-400 hover:text-zinc-100 transition-colors"
              aria-label="Back to contracts"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Back
            </button>
            <h1 className="text-2xl font-bold text-zinc-100">{contract.label}</h1>
            <NetworkBadge network={contract.network} />
            <div className="flex items-center gap-1.5">
              <SyncIndicator status={syncStatus} />
              {lastSyncedAt && (
                <span className="text-xs text-zinc-500" title={formatDate(lastSyncedAt)}>
                  · polled {formatRelativeTime(lastSyncedAt)}
                </span>
              )}
            </div>
            {isPaused && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-900/30 border border-amber-700 text-xs font-medium text-amber-400">
                Paused
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <a
              href={explorerContractUrl(contract.network, contract.contract_id, explorer)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-mono text-indigo-400 hover:text-indigo-300 transition-colors break-all"
            >
              {truncateId(contract.contract_id, 12)}
            </a>
            <CopyButton text={contract.contract_id} />
          </div>
        </div>
        <div className="no-print flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <Button onClick={() => window.print()} variant="secondary" size="sm">
            Print / Export PDF
          </Button>
          <Button onClick={handleToggleEnabled} variant="secondary" size="sm">
            {isPaused ? 'Resume' : 'Pause'}
          </Button>
          <Button onClick={handleDuplicate} variant="secondary" size="sm">
            Duplicate
          </Button>
          <Button
            onClick={openEditMetadata}
            variant="secondary"
            size="sm"
            className="flex-1 sm:flex-none"
          >
            Edit Details
          </Button>
          <Button
            onClick={openEditRules}
            variant="secondary"
            size="sm"
            className="flex-1 sm:flex-none"
          >
            Edit Rules
          </Button>
          <Button
            onClick={() => setShowClearHistory(true)}
            variant="secondary"
            size="sm"
            className="flex-1 sm:flex-none"
          >
            Clear History
          </Button>
          <Button
            onClick={() => setShowDelete(true)}
            variant="danger"
            size="sm"
            className="flex-1 sm:flex-none"
          >
            Delete
          </Button>
        </div>
      </div>

      {/* Tab navigation (#629) */}
      <div role="tablist" aria-label="Contract detail sections" className="flex gap-1 border-b border-zinc-800">
        {TABS.map((tab, index) => (
          <button
            key={tab.id}
            id={`contract-tab-${tab.id}`}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            aria-controls={`contract-tabpanel-${tab.id}`}
            tabIndex={activeTab === tab.id ? 0 : -1}
            onClick={() => selectTab(tab.id)}
            onKeyDown={(e) => handleTabKeyDown(e, index)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px ${
              activeTab === tab.id
                ? 'border-indigo-500 text-zinc-100'
                : 'border-transparent text-zinc-500 hover:text-zinc-300'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Overview tab */}
      <div
        id="contract-tabpanel-overview"
        role="tabpanel"
        aria-labelledby="contract-tab-overview"
        hidden={activeTab !== 'overview'}
        className="space-y-8"
      >
      <WebhookTestHistoryPanel outcomes={testHistory} />

      {/* Metadata */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          {/* Webhook URL — inline edit */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-zinc-500 uppercase tracking-wider">Webhook URL</span>
              <div className="flex items-center gap-2">
                {!editingWebhook && (
                  <>
                    <button
                      type="button"
                      onClick={handleTestWebhook}
                      disabled={testStatus === 'sending' || offline}
                      className="px-2 py-0.5 rounded-md border border-zinc-700 hover:border-zinc-500 text-xs text-zinc-300 hover:text-zinc-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      title={offline ? 'Unavailable while offline' : 'Send a test payload to this webhook endpoint'}
                      data-tour-test-webhook
                    >
                      {testStatus === 'sending' ? 'Sending…' : testStatus === 'ok' ? `${testStatusCode} OK` : testStatus === 'error' ? `${testStatusCode ?? 'ERR'} Failed` : 'Send test'}
                    </button>
                    {offline && <span className="text-xs text-zinc-500">Offline — test unavailable</span>}
                    <button
                      type="button"
                      onClick={() => { setEditingWebhook(true); setInlineWebhookUrl(contract.webhook_url); setInlineWebhookError(null) }}
                      className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
                    >
                      Edit
                    </button>
                  </>
                )}
              </div>
            </div>
            {editingWebhook ? (
              <div className="space-y-2">
                <input
                  type="url"
                  value={inlineWebhookUrl}
                  onChange={(e) => setInlineWebhookUrl(e.target.value)}
                  placeholder="https://your-server.com/webhook"
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
                />
                {inlineWebhookError && (
                  <p className="text-xs text-red-400">{inlineWebhookError}</p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleInlineWebhookSave}
                    disabled={webhookSaving}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-medium text-white transition-colors"
                  >
                    {webhookSaving ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEditingWebhook(false); setInlineWebhookError(null) }}
                    className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {contract.webhook_url ? (
                  <>
                    <CopyButton text={contract.webhook_url} />
                    <a
                      href={contract.webhook_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-indigo-400 hover:text-indigo-300 font-mono truncate max-w-xs"
                    >
                      {contract.webhook_url}
                    </a>
                  </>
                ) : (
                  <span className="text-sm text-zinc-500">Not configured</span>
                )}
              </div>
            )}
            {testStatus === 'error' && testError && !editingWebhook && (
              <p className="mt-1 text-xs text-red-400">{testError}</p>
            )}
            {testStatus === 'ok' && !editingWebhook && (
              <p className="mt-1 text-xs text-emerald-400">
                Test payload delivered — {testStatusCode} received{testLatency !== null ? ` · ${testLatency}ms` : ''}
              </p>
            )}
          </div>
        </div>
        {contract.webhook_secret && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-xs text-zinc-500">Webhook Secret</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSecretVisible((v) => !v)}
                  className="text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
                  aria-label={secretVisible ? 'Hide webhook secret' : 'Show webhook secret'}
                >
                  {secretVisible ? 'Hide' : 'Show'}
                </button>
                <CopyButton text={contract.webhook_secret} />
              </div>
            </div>
            <p className="text-sm text-zinc-300 font-mono break-all">
              {secretVisible || isEnvReference(contract.webhook_secret)
                ? contract.webhook_secret
                : `••••••••${contract.webhook_secret.slice(-4)}`}
            </p>
          </div>
        )}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 mb-1">Registered</p>
          <p
            className="text-sm text-zinc-300 cursor-help"
            title={`${formatDate(contract.created_at)} ${new Date(contract.created_at).toLocaleTimeString()}`}
          >
            {relativeCreatedAt || formatRelativeTime(contract.created_at)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">{formatDate(contract.created_at)}</p>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-500 mb-1">{alerts.length === 0 ? 'Total Alerts' : 'Last Alert'}</p>
          {alerts.length === 0 ? (
            <p className="text-sm text-zinc-300">No alerts yet</p>
          ) : (
            <>
              <p className="text-sm text-zinc-300" title={isoString(alerts[0].timestamp)}>{tzFormatDate(alerts[0].timestamp)}</p>
              <p className="text-xs text-zinc-500 mt-1" title={isoString(alerts[0].timestamp)}>
                {mode === 'utc'
                  ? new Date(alerts[0].timestamp).toLocaleTimeString('en-US', { timeZone: 'UTC' }) + ' UTC'
                  : new Date(alerts[0].timestamp).toLocaleTimeString()}
              </p>
            </>
          )}
        </div>
        {!chainMetadataError && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
            <p className="text-xs text-zinc-500 mb-1">WASM Hash</p>
            {chainMetadataLoading ? (
              <div className="h-4 w-32 bg-zinc-800 rounded animate-pulse" />
            ) : chainMetadata?.isSac ? (
              <p className="text-sm text-zinc-300">Stellar Asset Contract</p>
            ) : chainMetadata?.wasmHash ? (
              <div className="flex items-center gap-2">
                <span className="text-sm font-mono text-zinc-300 break-all">
                  {truncateId(chainMetadata.wasmHash, 8)}
                </span>
                <CopyButton text={chainMetadata.wasmHash} />
              </div>
            ) : (
              <p className="text-sm text-zinc-500">Unavailable</p>
            )}
          </div>
        )}
        {contract.notes && (
          <div className="sm:col-span-3">
            <MetadataSection label="Notes">
              <p className="whitespace-pre-wrap break-words">{contract.notes}</p>
            </MetadataSection>
          </div>
        )}
        {!chainMetadataError && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
            <p className="text-xs text-zinc-500 mb-1">Last Modified Ledger</p>
            {chainMetadataLoading ? (
              <div className="h-4 w-20 bg-zinc-800 rounded animate-pulse" />
            ) : chainMetadata?.lastModifiedLedger != null ? (
              <p className="text-sm text-zinc-300 font-mono">
                {chainMetadata.lastModifiedLedger.toLocaleString()}
              </p>
            ) : (
              <p className="text-sm text-zinc-500">Unavailable</p>
            )}
          </div>
        )}
      </div>

      {/* Instance TTL / Expiry */}
      <div>
        <h2 className="text-lg font-semibold text-zinc-100 mb-3">Instance Expiry</h2>
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
          {ttlLoading ? (
            <p className="text-sm text-zinc-500">Loading instance TTL…</p>
          ) : ttlError ? (
            <p className="text-sm text-zinc-500">{ttlError}</p>
          ) : liveUntilLedgerSeq === null ? (
            <p className="text-sm text-zinc-500">No TTL information available.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                <div>
                  <p className="text-xs text-zinc-500">Live Until Ledger</p>
                  <p className="text-sm font-mono text-zinc-300">{liveUntilLedgerSeq}</p>
                </div>
                <div>
                  <p className="text-xs text-zinc-500">Estimated Expiry</p>
                  <p className="text-sm text-zinc-300">
                    {expiryDate ? expiryDate.toLocaleString() : 'Unknown'}
                  </p>
                </div>
                {daysToExpiry !== null && (
                  <div>
                    <p className="text-xs text-zinc-500">Time Remaining</p>
                    <p className="text-sm text-zinc-300">
                      {daysToExpiry <= 0 ? 'Expired or expiring today' : `${daysToExpiry} day${daysToExpiry === 1 ? '' : 's'}`}
                    </p>
                  </div>
                )}
              </div>
              {expirySeverity && (
                <div
                  className={
                    expirySeverity === 'red'
                      ? 'bg-red-900/20 border border-red-800 rounded-lg p-3'
                      : 'bg-amber-900/20 border border-amber-800 rounded-lg p-3'
                  }
                >
                  <p className={expirySeverity === 'red' ? 'text-xs text-red-400 red' : 'text-xs text-amber-400 amber'}>
                    {expirySeverity === 'red'
                      ? 'This contract instance expires in under 7 days. Extend its TTL to avoid archival.'
                      : 'This contract instance expires in under 30 days. Consider extending its TTL.'}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Timezone toggle (#425) */}
      <div className="flex items-center gap-2 text-xs text-zinc-500">
        <span>Timezone:</span>
        <button
          type="button"
          onClick={toggleMode}
          className="px-2 py-1 rounded-md border border-zinc-700 hover:border-zinc-500 text-zinc-300 hover:text-zinc-100 transition-colors"
          title="Toggle between local and UTC time display"
        >
          {mode === 'utc' ? 'UTC' : 'Local'}
        </button>
        <span className="text-zinc-600">·</span>
        <span>Hover any timestamp to see full ISO-8601</span>
      </div>
      </div>
      {/* end Overview tab */}

      {/* Activity tab (#832): alerts and configuration changes, newest first */}
      <div
        id="contract-tabpanel-activity"
        role="tabpanel"
        aria-labelledby="contract-tab-activity"
        hidden={activeTab !== 'activity'}
        className="space-y-4"
      >
        <h2 className="text-lg font-semibold text-zinc-100">Activity</h2>
        {timeline.length === 0 ? (
          <p className="text-sm text-zinc-500">No alerts or configuration changes yet.</p>
        ) : (
          <ol className="space-y-2" aria-label="Contract activity timeline">
            {timeline.map((entry) => (
              <li key={entry.key}>
                <button
                  type="button"
                  onClick={() => selectTab(entry.tab)}
                  className="w-full text-left flex items-start gap-3 px-4 py-3 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-600 transition-colors"
                >
                  <span
                    className={`mt-0.5 shrink-0 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded ${
                      entry.type === 'alert' ? 'bg-rose-500/10 text-rose-300' : 'bg-indigo-500/10 text-indigo-300'
                    }`}
                  >
                    {entry.type === 'alert' ? 'Alert' : 'Change'}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-zinc-200 break-words">
                      {entry.type === 'alert'
                        ? `${entry.alert.rule_name ?? entry.alert.rule_triggered}${entry.alert.function_name ? ` · ${entry.alert.function_name}` : ''}`
                        : entry.change.summary}
                    </span>
                    <span className="block text-xs text-zinc-500 mt-0.5">
                      {formatDate(entry.timestamp)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
      {/* end Activity tab */}

      {/* Alert Rules tab */}
      <div
        id="contract-tabpanel-rules"
        role="tabpanel"
        aria-labelledby="contract-tab-rules"
        hidden={activeTab !== 'rules'}
        className="space-y-8"
      >
      {/* Active Rules */}
      <div>
        <div className="flex items-center justify-end gap-2 mb-3">
          {contract.rules.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCopyRules(true)}
              className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
            >
              Copy rules
            </button>
          )}
        </div>
        <ActiveRulesList rules={contract.rules} contractId={contract.contract_id} />
      </div>

      {/* Activity Heatmap */}
      <div>
        <h2 className="text-lg font-semibold text-zinc-100 mb-3">Alert Activity</h2>
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
          <AlertHeatmap alerts={alerts} contractId={contract.contract_id} />
        </div>
      </div>
      </div>
      {/* end Alert Rules tab */}

      {/* Webhook History tab */}
      <div
        id="contract-tabpanel-webhooks"
        role="tabpanel"
        aria-labelledby="contract-tab-webhooks"
        hidden={activeTab !== 'webhooks'}
        className="space-y-8"
      >
      {/* Alert History */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
          <h2 className="text-lg font-semibold text-zinc-100">Alert History</h2>
          <div className="relative w-full sm:w-64">
            <label htmlFor="hash-search" className="sr-only">Search by transaction hash</label>
            <input
              id="hash-search"
              type="text"
              placeholder="Search by transaction hash..."
              value={searchHash}
              onChange={(e) => setSearchHash(e.target.value)}
              className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
            />
            {searchHash && (
              <button
                onClick={() => setSearchHash('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
          <AlertChipBar chips={alertChips} active={activeAlertChip} onSelect={selectAlertChip} />
          <WebhookLog alerts={filteredAlerts} network={contract.network} />
        </div>
      </div>

      {/* Recent Activity */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-zinc-100">Recent activity</h2>
          <button
            onClick={refreshEvents}
            disabled={eventsLoading}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg
              className={`w-4 h-4 ${eventsLoading ? 'animate-spin' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Refresh
          </button>
        </div>
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6">
          {eventsLoading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-10 bg-zinc-800 rounded animate-pulse" />
              ))}
            </div>
          ) : eventsError ? (
            <div className="text-center space-y-3 py-4">
              <p className="text-sm text-zinc-400">Failed to load recent events.</p>
              <button
                onClick={refreshEvents}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
              >
                Retry
              </button>
            </div>
          ) : events.length === 0 ? (
            <p className="text-sm text-zinc-500">No recent events</p>
          ) : (
            <ul className="divide-y divide-zinc-800">
              {events.slice(0, 20).map((event, i) => (
                <li key={`${event.txHash}-${i}`} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-sm font-medium text-zinc-200">{event.type}</span>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono text-zinc-500">
                        Ledger {event.ledger.toLocaleString()}
                      </span>
                      <a
                        href={explorerTxUrl(contract.network, event.txHash)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
                      >
                        View tx
                      </a>
                    </div>
                  </div>
                  {event.topics.length > 0 && (
                    <p className="text-xs font-mono text-zinc-400 break-all">
                      {event.topics.map((t) => JSON.stringify(t)).join(' · ')}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      </div>
      {/* end Webhook History tab */}

      {/* Edit Metadata Modal */}
      {showEditMetadata && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-6 max-w-lg w-full space-y-4">
            <h2 className="text-lg font-semibold text-zinc-100">Edit Contract Details</h2>
            
            <div className="space-y-4">
              {/* Label field */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label htmlFor="edit-label" className="block text-sm font-medium text-zinc-300">
                    Label
                  </label>
                  <span className="text-xs text-zinc-500">{editedLabel.length}/100</span>
                </div>
                <input
                  id="edit-label"
                  type="text"
                  value={editedLabel}
                  onChange={(e) => setEditedLabel(e.target.value)}
                  placeholder="My Contract"
                  maxLength={100}
                  className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
                <p className="text-xs text-zinc-500 mt-1">
                  {editedLabel.length}/100
                </p>
              </div>


              {/* Webhook URL field */}
              <div>
                <label htmlFor="edit-webhook" className="block text-sm font-medium text-zinc-300 mb-2">
                  Webhook URL
                </label>
                <input
                  id="edit-webhook"
                  type="url"
                  value={editedWebhookUrl}
                  onChange={(e) => setEditedWebhookUrl(e.target.value)}
                  placeholder="https://example.com/webhook"
                  className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                />
                <p className="text-xs text-zinc-500 mt-1">
                  Must be a valid HTTP or HTTPS URL
                </p>
              </div>

              {/* Webhook Secret field */}
              <div>
                <label htmlFor="edit-webhook-secret" className="block text-sm font-medium text-zinc-300 mb-2">
                  Webhook Secret (Optional)
                </label>
                <div className="flex gap-1 mb-2" role="group" aria-label="Secret storage mode">
                  {(['plaintext', 'env'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={editedSecretMode === mode}
                      onClick={() => {
                        setEditedSecretMode(mode)
                        setMetadataError(null)
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs border transition-colors ${
                        editedSecretMode === mode
                          ? 'border-indigo-500 bg-indigo-500/10 text-indigo-300'
                          : 'border-zinc-700 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {mode === 'plaintext' ? 'Plaintext' : 'Environment variable'}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    id="edit-webhook-secret"
                    type={showWebhookSecret || editedSecretMode === 'env' ? 'text' : 'password'}
                    value={editedWebhookSecret}
                    onChange={(e) => setEditedWebhookSecret(e.target.value)}
                    placeholder={editedSecretMode === 'env' ? '${TXWATCH_WEBHOOK_SECRET}' : 'Your HMAC secret key'}
                    aria-describedby="edit-webhook-secret-help"
                    className="flex-1 px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  />
                  {editedSecretMode === 'plaintext' && (
                    <button
                      type="button"
                      onClick={() => setShowWebhookSecret(!showWebhookSecret)}
                      className="px-3 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors whitespace-nowrap"
                    >
                      {showWebhookSecret ? 'Hide' : 'Show'}
                    </button>
                  )}
                  {editedSecretMode === 'plaintext' && (
                    <button
                      type="button"
                      onClick={() => {
                        const array = new Uint8Array(32)
                        crypto.getRandomValues(array)
                        const newSecret = Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('')
                        setEditedWebhookSecret(newSecret)
                        setShowWebhookSecret(true)
                        setSecretRotated(true)
                      }}
                      className="px-3 py-2 rounded-lg border border-amber-700 hover:border-amber-500 text-sm text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap"
                      title="Generate a new random secret — save to apply"
                    >
                      Rotate
                    </button>
                  )}
                </div>
                {editedSecretMode === 'plaintext' && showWebhookSecret && editedWebhookSecret && (
                  <div className="flex items-center gap-2 mt-2">
                    <span className="text-xs font-mono text-zinc-400 break-all">{editedWebhookSecret}</span>
                    <CopyButton text={editedWebhookSecret} />
                  </div>
                )}
                <p id="edit-webhook-secret-help" className="text-xs text-zinc-500 mt-1">
                  {editedSecretMode === 'env'
                    ? 'Enter a reference like ${VAR_NAME}. Core resolves it from the environment when signing payloads.'
                    : 'Used to sign payloads with HMAC-SHA256. Receivers can verify the X-TxWatch-Signature header.'}
                </p>
                <p className="text-xs text-amber-500 mt-1">
                  Rotating the secret will invalidate existing signatures — update your receiver before saving.
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  {editedSecretMode === 'env' ? EXPORT_SECRET_WARNING_ENV : EXPORT_SECRET_WARNING_PLAINTEXT}
                </p>
                {secretRotated && (
                  <p className="text-xs text-indigo-300 mt-1">
                    After saving, send a test webhook to confirm your receiver accepts the new secret.
                  </p>
                )}
              </div>

              {/* Notes field */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label htmlFor="edit-notes" className="block text-sm font-medium text-zinc-300">
                    Notes (Optional)
                  </label>
                  <span className="text-xs text-zinc-500">
                    {editedNotes.length}/{MAX_NOTES_LENGTH}
                  </span>
                </div>
                <textarea
                  id="edit-notes"
                  value={editedNotes}
                  onChange={(e) => setEditedNotes(e.target.value)}
                  placeholder="What does this contract do? Anything worth remembering."
                  maxLength={MAX_NOTES_LENGTH}
                  rows={4}
                  className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-y"
                />
                <p className="text-xs text-zinc-500 mt-1">
                  Free-text notes shown on this page. Up to {MAX_NOTES_LENGTH} characters.
                </p>
              </div>

              {/* Tags field */}
              <div>
                <p className="block text-sm font-medium text-zinc-300 mb-2">Tags (Optional)</p>
                <TagsEditor
                  tags={editedTags}
                  onChange={(next) => { setEditedTags(next); setMetadataError(null) }}
                  errors={tagsAttempted ? validateTags(editedTags) : []}
                />
              </div>
            </div>

            {metadataError && (
              <div className="bg-red-900/20 border border-red-800 rounded-lg p-3">
                <p className="text-xs text-red-400">{metadataError}</p>
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <button
                onClick={saveMetadata}
                className="flex-1 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
              >
                Save Changes
              </button>
              <button
                onClick={handleCancelMetadataEdit}
                className="flex-1 px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      {showDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-6 max-w-sm w-full space-y-4">
            <h2 className="text-lg font-semibold text-zinc-100">Delete Contract?</h2>
            <div className="space-y-2 text-sm text-zinc-400">
              <p>
                This will remove <span className="text-zinc-200 font-medium">{contract.label}</span>. You&apos;ll have a few seconds to undo.
              </p>
              <p className="text-xs text-zinc-500">
                Deleted data:
              </p>
              <ul className="text-xs text-zinc-500 list-disc list-inside space-y-1">
                <li>Contract configuration and alert rules</li>
                <li>All {alerts.length} alert {alerts.length === 1 ? 'record' : 'records'}</li>
              </ul>
            </div>
            {isMainnet && (
              <div>
                <label htmlFor="delete-confirm" className="block text-sm font-medium text-zinc-300 mb-2">
                  Type <span className="text-zinc-100 font-mono">{contract.label}</span> to confirm
                </label>
                <input
                  id="delete-confirm"
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder={contract.label}
                  autoComplete="off"
                  className="w-full px-3 py-2 bg-zinc-800 border border-zinc-700 rounded-lg text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent"
                />
              </div>
            )}
            <div className="flex gap-3">
              <Button
                onClick={handleDelete}
                disabled={!canDelete}
                variant="danger"
                size="md"
                className="flex-1"
              >
                Delete
              </Button>
              <Button
                onClick={() => { setShowDelete(false); setDeleteConfirmText('') }}
                variant="secondary"
                size="md"
                className="flex-1"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}

      {showEditRules && (
        <EditRulesModal
          initialRules={editedRules}
          onSave={handleSaveRules}
          onClose={() => setShowEditRules(false)}
          onRuleEvent={(rules, action) =>
            trackEvent(action === 'remove' ? 'rule_removed' : 'rule_added', {
              contractId: params.id,
              ruleCount: rules.length,
            })
          }
        />
      )}

      {showCopyRules && (
        <CopyRulesModal
          sourceContractId={contract.id}
          rules={contract.rules}
          onClose={() => setShowCopyRules(false)}
        />
      )}

      {showDelete && (
        <DeleteContractModal
          contractLabel={contract.label}
          alertCount={alerts.length}
          onConfirm={handleDelete}
          onClose={() => setShowDelete(false)}
        />
      )}

      {showClearHistory && (
        <ClearHistoryModal
          contractLabel={contract.label}
          alertCount={getAlerts(contract.contract_id).length}
          onConfirm={handleClearHistory}
          onClose={() => setShowClearHistory(false)}
        />
      )}
    </div>
  )
}

export default function ContractDetailPageWithBoundary(props: { params: { id: string } }) {
  return (
    <ContractDetailErrorBoundary>
      <ContractDetailPage {...props} />
    </ContractDetailErrorBoundary>
  )
}
