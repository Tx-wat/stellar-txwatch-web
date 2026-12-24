'use client'

import { useEffect, useRef, useState } from 'react'
import { getSettings, saveSettings, getStorageUsage } from '@/lib/storage'
import {
  getApiKey,
  setApiKey,
  clearApiKey,
  getApiKeyStorageMode,
  setApiKeyStorageMode,
  type CredentialStorageMode,
} from '@/lib/credentialStorage'
import { getQuotaBand } from '@/lib/storageQuota'
import { testApiConnection } from '@/lib/api'
import { runMaintenance, MaintenanceReport } from '@/lib/storageMaintenance'
import { EXPLORERS, ExplorerId } from '@/lib/stellar'
import type { MaintenanceReport } from '@/lib/storageMaintenance'
import Toast from '@/components/Toast'
import SettingsSectionNav from '@/components/SettingsSectionNav'
import { ALERT_SOUND_PRESETS, DEFAULT_SOUND_PRESET, DEFAULT_SOUND_VOLUME, clampVolume, normalizeSoundPreset, playAlertSound } from '@/lib/alertSounds'
import { runMaintenance, type MaintenanceReport } from '@/lib/storageMaintenance'
import { getStorageKeyDiagnostics, exportStorageKeyAsJson, clearStorageKey, type StorageKeyDiagnostic } from '@/lib/storageDiagnostics'
import { useOnboardingTour } from '@/hooks/useOnboardingTour'
import TemplateLibrary from '@/components/TemplateLibrary'

type TestStatus = 'idle' | 'testing' | 'ok' | 'error'

export default function SettingsPage() {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [apiKey, setApiKeyState] = useState('')
  const [inputKey, setInputKey] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [apiKeyStorageMode, setApiKeyStorageModeState] = useState<CredentialStorageMode>('local')
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)

  const [testStatus, setTestStatus] = useState<TestStatus>('idle')
  const [testMessage, setTestMessage] = useState<string | null>(null)
  const testAbortRef = useRef<AbortController | null>(null)

  const [explorer, setExplorerState] = useState<ExplorerId>('stellar-expert')
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [pushEnabled, setPushEnabled] = useState(false)

  const [soundEnabled, setSoundEnabled] = useState(false)
  const [soundPreset, setSoundPreset] = useState(DEFAULT_SOUND_PRESET)
  const [soundVolume, setSoundVolume] = useState(DEFAULT_SOUND_VOLUME)
  const [pushEnabled, setPushEnabled] = useState(false)
  const [notifyAlertFired, setNotifyAlertFired] = useState(true)
  const [notifyDeliveryFailed, setNotifyDeliveryFailed] = useState(true)
  const [notificationPermission, setNotificationPermission] = useState<'granted' | 'denied' | 'default' | 'unsupported'>('default')

  // Stream connection settings (#744): mirrors the API Key card's UX exactly.
  const [streamUrl, setStreamUrlState] = useState('')
  const [streamUrlInput, setStreamUrlInput] = useState('')
  const [streamUrlError, setStreamUrlError] = useState<string | null>(null)
  const [streamToken, setStreamTokenState] = useState('')
  const [streamTokenInput, setStreamTokenInput] = useState('')
  const [streamTokenRevealed, setStreamTokenRevealed] = useState(false)
  const [streamTokenEditing, setStreamTokenEditing] = useState(false)
  const [streamTokenStorageMode, setStreamTokenStorageModeState] = useState<CredentialStorageMode>('local')
  const [streamTestStatus, setStreamTestStatus] = useState<TestStatus>('idle')
  const [streamTestMessage, setStreamTestMessage] = useState<string | null>(null)
  const streamTestAbortRef = useRef<AbortController | null>(null)

  const [maintenanceReport, setMaintenanceReport] = useState<MaintenanceReport | null>(null)
  const [storageUsage, setStorageUsage] = useState<{ usedBytes: number; quotaBytes: number } | null>(null)
  const [storageDiagnostics, setStorageDiagnostics] = useState<StorageKeyDiagnostic[]>([])
  const [clearTarget, setClearTarget] = useState<StorageKeyDiagnostic | null>(null)

  const tour = useOnboardingTour()

  // Retention settings (#750) — unset fields fall back to lib/constants.ts defaults.
  const [retentionDaysInput, setRetentionDaysInput] = useState(String(ALERTS_RETENTION_DAYS))
  const [perContractCapInput, setPerContractCapInput] = useState(String(MAX_ALERTS_PER_CONTRACT))
  const [quotaBudgetPercentInput, setQuotaBudgetPercentInput] = useState(
    String(Math.round(STORAGE_CRITICAL_RATIO * 100))
  )
  const [retentionError, setRetentionError] = useState<string | null>(null)

  const apiConfigured = !!process.env.NEXT_PUBLIC_API_URL
  const hasKey = apiKey.length > 0
  const dataSource = describeDataSource({ apiConfigured, hasKey })

  function refreshStorageDiagnostics() {
    setStorageDiagnostics(getStorageKeyDiagnostics())
    setStorageUsage(getStorageUsage())
  }

  // Hydrate stored key and settings on client mount
  useEffect(() => {
    const stored = getApiKey()
    if (stored) {
      setApiKeyState(stored)
      setInputKey(stored)
    }
    setApiKeyStorageModeState(getApiKeyStorageMode())
    const settings = getSettings()
    setExplorerState(settings.explorer)
    setSoundEnabled(!!settings.soundNotification)
    setSoundPreset(normalizeSoundPreset(settings.soundPreset))
    setSoundVolume(clampVolume(settings.soundVolume))
    setPushEnabled(!!settings.pushNotification)
    setStreamUrlState(settings.streamUrl ?? '')
    setStreamUrlInput(settings.streamUrl ?? '')
    const ev = settings.notificationEvents
    setNotifyAlertFired(ev?.alertFired ?? !!settings.pushNotification)
    setNotifyDeliveryFailed(ev?.deliveryFailed ?? false)
    if (settings.retention?.retentionDays) {
      setRetentionDaysInput(String(settings.retention.retentionDays))
    }
    if (settings.retention?.perContractCap) {
      setPerContractCapInput(String(settings.retention.perContractCap))
    }
    if (settings.retention?.quotaBudgetPercent) {
      setQuotaBudgetPercentInput(String(settings.retention.quotaBudgetPercent))
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotificationPermission(Notification.permission as 'granted' | 'denied' | 'default')
    } else {
      setNotificationPermission('unsupported')
    }
    refreshStorageDiagnostics()
    setMounted(true)
  }, [])

  // Cancel any in-flight connection tests on unmount
  useEffect(() => () => {
    testAbortRef.current?.abort()
    streamTestAbortRef.current?.abort()
  }, [])

  function maskKey(key: string): string {
    return maskCredential(key)
  }

  function handleSave() {
    const trimmed = inputKey.trim()
    if (!trimmed) {
      setToast({ message: 'API key cannot be empty', type: 'error' })
      return
    }
    setSaving(true)
    setApiKey(trimmed, apiKeyStorageMode)
    setApiKeyState(trimmed)
    setSaving(false)
    setEditing(false)
    setTestStatus('idle')
    setTestMessage(null)
    setToast({ message: 'API key saved', type: 'success' })
  }

  function handleStorageModeChange(mode: CredentialStorageMode) {
    if (mode === apiKeyStorageMode) return
    const confirmation = mode === 'session'
      ? 'Move this API key to session storage? It will be removed when you close this tab.'
      : 'Move this API key to persistent local storage? It will remain after browser restarts.'
    if (!window.confirm(confirmation)) return

    setApiKeyStorageMode(mode)
    setApiKeyStorageModeState(mode)
    setToast({
      message: mode === 'session'
        ? 'API key moved to session storage'
        : 'API key moved to local storage',
      type: 'success',
    })
  }

  function handleClear() {
    clearApiKey()
    setApiKeyState('')
    setInputKey('')
    setRevealed(false)
    setEditing(false)
    setTestStatus('idle')
    setTestMessage(null)
    setToast({ message: 'API key cleared', type: 'success' })
  }

  function handleCancelEdit() {
    setInputKey(apiKey)
    setEditing(false)
  }

  async function handleTestConnection() {
    if (!apiConfigured) {
      setTestStatus('error')
      setTestMessage('NEXT_PUBLIC_API_URL is not configured. Set it in .env.local to enable backend connection.')
      return
    }
    testAbortRef.current?.abort()
    const controller = new AbortController()
    testAbortRef.current = controller

    setTestStatus('testing')
    setTestMessage(null)

    try {
      const result = await testApiConnection(controller.signal)
      setTestStatus(result.ok ? 'ok' : 'error')
      setTestMessage(result.message)
    } catch (err) {
      setTestStatus('error')
      setTestMessage(err instanceof Error ? err.message : 'Connection failed')
    }
  }

  function handleSaveExplorer(id: ExplorerId) {
    setExplorerState(id)
    saveSettings({ explorer: id })
    setToast({ message: 'Explorer preference saved', type: 'success' })
  }

  function handleSaveRetention() {
    const retentionDays = Number(retentionDaysInput)
    const perContractCap = Number(perContractCapInput)
    const quotaBudgetPercent = Number(quotaBudgetPercentInput)

    if (!Number.isFinite(retentionDays) || retentionDays <= 0) {
      setRetentionError('Retention days must be a positive number.')
      return
    }
    if (!Number.isFinite(perContractCap) || perContractCap <= 0) {
      setRetentionError('Per-contract cap must be a positive number.')
      return
    }
    if (!Number.isFinite(quotaBudgetPercent) || quotaBudgetPercent <= 0 || quotaBudgetPercent > 100) {
      setRetentionError('Quota budget must be a percentage between 1 and 100.')
      return
    }

    setRetentionError(null)
    saveSettings({ retention: { retentionDays, perContractCap, quotaBudgetPercent } })
    setToast({ message: 'Retention settings saved', type: 'success' })
  }

  if (!mounted) return null

  return (
    <>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <div className="max-w-2xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Settings</h1>
          <p className="text-sm text-zinc-500 mt-1">Manage your API key for txwatch-core backend authentication</p>
        </div>

        <SettingsSectionNav />

        {/* API Mode banner */}
        <div className={`rounded-lg border px-4 py-3 text-sm ${
          apiConfigured
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
            : 'bg-amber-500/10 border-amber-500/20 text-amber-400'
        }`}>
          {apiConfigured
            ? '✓ Backend API mode active — requests will be authenticated with your API key.'
            : '⚠ NEXT_PUBLIC_API_URL is not set. The app is running in local/mock mode. Set NEXT_PUBLIC_API_URL in .env.local to use the backend.'}
        </div>

        {/* Storage usage card */}
        <StorageUsageCard usage={storageUsage} />

        {/* API Key card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-5">
          <div data-tour-settings-api-key>
            <h2 className="text-lg font-semibold text-zinc-100">API Key</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Choose where this bearer credential is stored. Persistent local storage survives browser restarts;
              session storage is removed when this tab closes.
            </p>
          </div>

          <fieldset>
            <legend className="block text-sm font-medium text-zinc-300 mb-1.5">Credential storage</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="API key storage mode">
              {(['local', 'session'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={apiKeyStorageMode === mode}
                  onClick={() => handleStorageModeChange(mode)}
                  className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                    apiKeyStorageMode === mode
                      ? 'border-indigo-500 bg-indigo-500/10 text-zinc-100'
                      : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'
                  }`}
                >
                  {mode === 'local' ? 'Local storage' : 'Session storage'}
                </button>
              ))}
            </div>
            <p className="text-xs text-zinc-500 mt-2">
              {apiKeyStorageMode === 'session'
                ? 'Active mode: Session — this key is cleared when the tab closes.'
                : 'Active mode: Local — this key persists across browser restarts.'}
            </p>
          </fieldset>

          {apiKey && !editing ? (
            <>
              {/* Display saved key */}
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1.5">Current Key</label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm font-mono text-zinc-100 overflow-x-auto">
                    {revealed ? apiKey : maskKey(apiKey)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevealed((r) => !r)}
                    className="px-3 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors whitespace-nowrap"
                    aria-label={revealed ? 'Hide key' : 'Reveal key'}
                  >
                    {revealed ? 'Hide' : 'Reveal'}
                  </button>
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => { setEditing(true); setInputKey(apiKey); setRevealed(false) }}
                  className="px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="px-4 py-2 rounded-lg border border-red-700 hover:border-red-500 text-sm text-red-400 hover:text-red-300 transition-colors"
                >
                  Clear
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Input new key */}
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1.5">
                  {apiKey ? 'New API Key' : 'Enter API Key'}
                </label>
                <input
                  type={revealed ? 'text' : 'password'}
                  placeholder="Paste your txwatch-core API key"
                  value={inputKey}
                  onChange={(e) => setInputKey(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || !inputKey.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors"
                >
                  {saving ? 'Saving...' : 'Save Key'}
                </button>
                {apiKey && (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="px-4 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRevealed((r) => !r)}
                  className="px-3 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
                >
                  {revealed ? 'Hide' : 'Reveal'}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Explorer Preference card */}
        <div id="explorer" className="bg-zinc-900 scroll-mt-20 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Explorer Preference</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Choose which block explorer opens when you click transaction and contract links.
            </p>
          </div>
          <div className="space-y-2">
            {EXPLORERS.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => handleSaveExplorer(e.id)}
                className={`w-full text-left rounded-lg border px-4 py-3 transition-colors ${
                  explorer === e.id
                    ? 'border-indigo-500 bg-indigo-500/10 text-zinc-100'
                    : 'border-zinc-700 hover:border-zinc-500 text-zinc-300'
                }`}
              >
                <p className="text-sm font-medium">{e.name}</p>
                <p className="text-xs text-zinc-500 mt-0.5">{e.description}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Test Connection card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div data-tour-settings-test-connection>
            <h2 className="text-lg font-semibold text-zinc-100">Test Connection</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Pings the txwatch-core <code className="text-zinc-400 font-mono">/health</code> endpoint with your stored API key.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testStatus === 'testing' || !apiKey}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors"
            >
              {testStatus === 'testing' ? 'Testing...' : 'Test Connection'}
            </button>

            {testStatus === 'ok' && (
              <span className="inline-flex items-center gap-1.5 text-sm text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Connected
              </span>
            )}
            {testStatus === 'error' && (
              <span className="inline-flex items-center gap-1.5 text-sm text-red-400">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                Failed
              </span>
            )}
          </div>

          {testMessage && (
            <div className={`text-sm rounded-lg px-3 py-2 border ${
              testStatus === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                : 'bg-red-500/10 border-red-500/20 text-red-400'
            }`}>
              {testMessage}
            </div>
          )}

          {!apiKey && (
            <p className="text-xs text-zinc-500">
              Save an API key first to test the connection.
            </p>
          )}
        </div>

        {/* Stream Connection card (#744) */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Stream Connection</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Configure the core engine&apos;s live alert stream endpoint (the address passed to{' '}
              <code className="text-zinc-400 font-mono">--stream-addr</code> on the engine side) and its bearer
              token (<code className="text-zinc-400 font-mono">--stream-token</code>). This is separate from the
              API key above, which authenticates REST reads/writes rather than the live stream.
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-300 mb-1.5">Stream URL</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="http://localhost:8081"
                value={streamUrlInput}
                onChange={(e) => { setStreamUrlInput(e.target.value); setStreamUrlError(null) }}
                className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
              />
              <button
                type="button"
                onClick={handleSaveStreamUrl}
                disabled={streamUrlInput.trim() === streamUrl}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors whitespace-nowrap"
              >
                Save
              </button>
            </div>
            {streamUrlError && <p className="text-xs text-red-400 mt-1.5">{streamUrlError}</p>}
          </div>

          <fieldset>
            <legend className="block text-sm font-medium text-zinc-300 mb-1.5">Stream token storage</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Stream token storage mode">
              {(['local', 'session'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={streamTokenStorageMode === mode}
                  onClick={() => handleStreamTokenStorageModeChange(mode)}
                  className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
                    streamTokenStorageMode === mode
                      ? 'border-indigo-500 bg-indigo-500/10 text-zinc-100'
                      : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'
                  }`}
                >
                  {mode === 'local' ? 'Local storage' : 'Session storage'}
                </button>
              ))}
            </div>
            <p className="text-xs text-zinc-500 mt-2">
              Like the API key, this bearer token is a credential: avoid session storage on a shared machine, and
              never paste it anywhere outside this field.
            </p>
          </fieldset>

          {streamToken && !streamTokenEditing ? (
            <>
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1.5">Current Token</label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm font-mono text-zinc-100 overflow-x-auto">
                    {streamTokenRevealed ? streamToken : maskKey(streamToken)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStreamTokenRevealed((r) => !r)}
                    className="px-3 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors whitespace-nowrap"
                    aria-label={streamTokenRevealed ? 'Hide token' : 'Reveal token'}
                  >
                    {streamTokenRevealed ? 'Hide' : 'Reveal'}
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => { setStreamTokenEditing(true); setStreamTokenInput(streamToken); setStreamTokenRevealed(false) }}
                  className="px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={handleClearStreamToken}
                  className="px-4 py-2 rounded-lg border border-red-700 hover:border-red-500 text-sm text-red-400 hover:text-red-300 transition-colors"
                >
                  Clear
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1.5">
                  {streamToken ? 'New Stream Token' : 'Enter Stream Token'}
                </label>
                <input
                  type={streamTokenRevealed ? 'text' : 'password'}
                  placeholder="Paste the engine's --stream-token value"
                  value={streamTokenInput}
                  onChange={(e) => setStreamTokenInput(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSaveStreamToken}
                  disabled={!streamTokenInput.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors"
                >
                  Save Token
                </button>
                {streamToken && (
                  <button
                    type="button"
                    onClick={handleCancelStreamTokenEdit}
                    className="px-4 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setStreamTokenRevealed((r) => !r)}
                  className="px-3 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
                >
                  {streamTokenRevealed ? 'Hide' : 'Reveal'}
                </button>
              </div>
            </>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleTestStreamConnection}
              disabled={streamTestStatus === 'testing' || !streamUrl}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors"
            >
              {streamTestStatus === 'testing' ? 'Testing...' : 'Test Stream'}
            </button>
            {streamTestStatus === 'ok' && (
              <span className="inline-flex items-center gap-1.5 text-sm text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Reachable
              </span>
            )}
            {streamTestStatus === 'error' && (
              <span className="inline-flex items-center gap-1.5 text-sm text-red-400">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                Failed
              </span>
            )}
          </div>
          {streamTestMessage && (
            <div className={`text-sm rounded-lg px-3 py-2 border ${
              streamTestStatus === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
                : 'bg-red-500/10 border-red-500/20 text-red-400'
            }`}>
              {streamTestMessage}
            </div>
          )}
          {!streamUrl && (
            <p className="text-xs text-zinc-500">Save a stream URL first to test the connection.</p>
          )}
          <p className="text-xs text-zinc-500">
            This pings the stream host&apos;s <code className="text-zinc-400 font-mono">/health</code> path as a
            best-effort reachability check — this app does not yet open the live SSE connection itself, so a
            successful test confirms the endpoint is reachable, not that streaming is wired up end-to-end.
          </p>
        </div>

        {/* Sound Notification card */}
        <div id="sound" className="bg-zinc-900 scroll-mt-20 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Sound Notifications</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Play a short audio tone when a new alert arrives. Choose a tone and volume that fit your workspace.
            </p>
          </div>
          <label className="inline-flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={(e) => {
                setSoundEnabled(e.target.checked)
                saveSettings({ soundNotification: e.target.checked })
              }}
              className="rounded border-zinc-700 bg-zinc-800 text-indigo-600 focus:ring-indigo-500 w-4 h-4"
              aria-label="Enable sound notifications"
            />
            <span className="text-sm text-zinc-300">Enable sound notifications</span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="block text-sm font-medium text-zinc-300 mb-1.5">Sound</span>
              <select
                value={soundPreset}
                onChange={(e) => {
                  const next = normalizeSoundPreset(e.target.value)
                  setSoundPreset(next)
                  saveSettings({ soundPreset: next })
                }}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
                aria-label="Alert sound preset"
              >
                {ALERT_SOUND_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label} — {p.description}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-sm font-medium text-zinc-300 mb-1.5">
                Volume <span className="text-zinc-500 font-normal">({Math.round(soundVolume * 100)}%)</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(soundVolume * 100)}
                onChange={(e) => {
                  const next = clampVolume(Number(e.target.value) / 100)
                  setSoundVolume(next)
                  saveSettings({ soundVolume: next })
                }}
                className="w-full accent-indigo-500"
                aria-label="Alert sound volume"
              />
            </label>
          </div>

          <div>
            <button
              type="button"
              onClick={() => { void playAlertSound({ preset: soundPreset, volume: soundVolume }) }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-200 transition-colors"
              aria-label="Preview alert sound"
            >
              Preview sound
            </button>
            <p className="text-xs text-zinc-500 mt-2">
              Preview uses your selected tone and volume. Sound is played only on a user action or when alerts arrive.
            </p>
          </div>
        </div>

        {/* Push Notification card */}
        <div id="push" className="bg-zinc-900 scroll-mt-20 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Browser Push Notifications</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Control browser notifications for alert events. Permission is requested only after a user action.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-zinc-400">Permission:</span>
            <span
              data-testid="notification-permission-state"
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium border ${
                notificationPermission === 'granted'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : notificationPermission === 'denied'
                    ? 'bg-red-500/10 border-red-500/30 text-red-300'
                    : 'bg-zinc-800 border-zinc-700 text-zinc-300'
              }`}
            >
              {notificationPermission === 'default' ? 'Not requested' : notificationPermission}
            </span>
            {notificationPermission === 'default' && (
              <button
                type="button"
                onClick={async () => {
                  if (typeof window === 'undefined' || !('Notification' in window)) {
                    setNotificationPermission('unsupported')
                    return
                  }
                  const perm = await Notification.requestPermission()
                  setNotificationPermission(perm as 'granted' | 'denied' | 'default')
                }}
                className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-xs text-zinc-200 transition-colors"
              >
                Request permission
              </button>
            )}
            {notificationPermission === 'denied' && (
              <a
                href="https://support.google.com/chrome/answer/3220216"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-indigo-400 hover:text-indigo-300 underline underline-offset-2"
              >
                How to re-enable in browser settings
              </a>
            )}
            {notificationPermission === 'unsupported' && (
              <span className="text-xs text-zinc-500">This browser does not support notifications.</span>
            )}
          </div>

          <div className="space-y-3 pt-1">
            <p className="text-sm font-medium text-zinc-300">Per-event opt-ins</p>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyAlertFired}
                onChange={(e) => {
                  const next = e.target.checked
                  setNotifyAlertFired(next)
                  const push = next || notifyDeliveryFailed
                  setPushEnabled(push)
                  saveSettings({
                    pushNotification: push,
                    notificationEvents: { alertFired: next, deliveryFailed: notifyDeliveryFailed },
                  })
                }}
                className="rounded border-zinc-700 bg-zinc-800 text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                aria-label="Notify on alert fired"
              />
              <span className="text-sm text-zinc-300">Alert fired (new alert received)</span>
            </label>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={notifyDeliveryFailed}
                onChange={(e) => {
                  const next = e.target.checked
                  setNotifyDeliveryFailed(next)
                  const push = notifyAlertFired || next
                  setPushEnabled(push)
                  saveSettings({
                    pushNotification: push,
                    notificationEvents: { alertFired: notifyAlertFired, deliveryFailed: next },
                  })
                }}
                className="rounded border-zinc-700 bg-zinc-800 text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                aria-label="Notify on delivery failed"
              />
              <span className="text-sm text-zinc-300">Delivery failed (webhook delivery error)</span>
            </label>
            <p className="text-xs text-zinc-500">
              Browser notifications are sent only for enabled event types and only when permission is granted.
            </p>
          </div>
        </div>

        {/* Alert retention card (#750) */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Alert Retention</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Controls how long alerts are kept and how many are kept per contract. Leave the
              defaults in place unless you're running into storage limits.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block">
              <span className="block text-sm font-medium text-zinc-300 mb-1.5">Retention (days)</span>
              <input
                type="number"
                min={1}
                value={retentionDaysInput}
                onChange={(e) => setRetentionDaysInput(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
                aria-label="Alert retention in days"
              />
            </label>
            <label className="block">
              <span className="block text-sm font-medium text-zinc-300 mb-1.5">Max alerts per contract</span>
              <input
                type="number"
                min={1}
                value={perContractCapInput}
                onChange={(e) => setPerContractCapInput(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
                aria-label="Maximum alerts per contract"
              />
            </label>
            <label className="block">
              <span className="block text-sm font-medium text-zinc-300 mb-1.5">Quota budget (%)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={quotaBudgetPercentInput}
                onChange={(e) => setQuotaBudgetPercentInput(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
                aria-label="Storage quota budget percentage before aggressive pruning"
              />
            </label>
          </div>

          {retentionError && (
            <p className="text-sm text-red-400" role="alert">{retentionError}</p>
          )}

          <div>
            <button
              type="button"
              onClick={handleSaveRetention}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-sm font-medium text-white transition-colors"
            >
              Save retention settings
            </button>
            <p className="text-xs text-zinc-500 mt-2">
              Takes effect immediately — existing alerts are re-pruned to the new bounds.
            </p>
          </div>
        </div>

        {/* Storage diagnostics card */}
        <div id="diagnostics" className="bg-zinc-900 scroll-mt-20 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Storage Diagnostics</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Inspect local storage usage and run maintenance (migrate, prune, reconcile, purge orphans).
            </p>
          </div>

          <div className="text-sm text-zinc-300">
            <span className="text-zinc-500">Usage:</span>{' '}
            <span data-testid="storage-usage">
              {storageUsage ? `${(storageUsage.usedBytes / 1024).toFixed(1)} KB / ${(storageUsage.quotaBytes / 1024 / 1024).toFixed(1)} MB` : '—'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const report = runMaintenance()
                setMaintenanceReport(report)
                refreshStorageDiagnostics()
                setToast({ message: `Maintenance complete (${report.totalMutations} mutations)`, type: 'success' })
              }}
              className="px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-200 transition-colors"
              aria-label="Run storage maintenance"
            >
              Run maintenance
            </button>
          </div>

          {maintenanceReport && (
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-3 space-y-2" data-testid="maintenance-report">
              <p className="text-xs text-zinc-400">
                Last run: {new Date(maintenanceReport.ranAt).toLocaleString()} · Total mutations: {maintenanceReport.totalMutations}
              </p>
              <ul className="text-xs text-zinc-300 space-y-1">
                {maintenanceReport.steps.map((s) => (
                  <li key={s.step}>
                    <span className="font-mono text-zinc-400">{s.step}</span>: {s.mutations} mutation(s)
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Per-key breakdown (#745) */}
          <div className="pt-2 space-y-2">
            <p className="text-sm font-medium text-zinc-300">Per-key breakdown</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-zinc-500 border-b border-zinc-800">
                    <th className="py-2 pr-3 font-medium">Key</th>
                    <th className="py-2 pr-3 font-medium">Entries</th>
                    <th className="py-2 pr-3 font-medium">Size</th>
                    <th className="py-2 pr-3 font-medium">Of quota</th>
                    <th className="py-2 pr-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {storageDiagnostics.filter((d) => d.entryCount > 0).map((d) => {
                    const pct = storageUsage && storageUsage.quotaBytes > 0 ? d.bytes / storageUsage.quotaBytes : 0
                    const band = storageUsage ? getQuotaBand(d.bytes, storageUsage.quotaBytes) : 'ok'
                    const barClass = band === 'critical' ? 'bg-red-500' : band === 'warning' ? 'bg-amber-500' : 'bg-indigo-500'
                    return (
                      <tr key={d.key} className="border-b border-zinc-900">
                        <td className="py-2 pr-3 text-zinc-200">{d.label}</td>
                        <td className="py-2 pr-3 text-zinc-400">{d.entryCount}</td>
                        <td className="py-2 pr-3 text-zinc-400">{(d.bytes / 1024).toFixed(1)} KB</td>
                        <td className="py-2 pr-3 w-32">
                          <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden" aria-hidden="true">
                            <div className={`h-full ${barClass}`} style={{ width: `${Math.min(100, pct * 100)}%` }} />
                          </div>
                        </td>
                        <td className="py-2 pr-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleExportKey(d)}
                            className="px-2 py-1 rounded border border-zinc-700 hover:border-zinc-500 text-xs text-zinc-300 mr-2"
                          >
                            Export
                          </button>
                          <button
                            type="button"
                            onClick={() => setClearTarget(d)}
                            disabled={!d.clearable}
                            title={d.clearable ? undefined : 'Clear contracts from the Contracts page instead — this preserves the undo toast and alert cascade.'}
                            className="px-2 py-1 rounded border border-red-800 hover:border-red-600 text-xs text-red-400 disabled:opacity-40 disabled:cursor-not-allowed disabled:border-zinc-800 disabled:text-zinc-600"
                          >
                            Clear
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                  {storageDiagnostics.every((d) => d.entryCount === 0) && (
                    <tr><td colSpan={5} className="py-3 text-zinc-500 text-xs">No data stored yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {clearTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
              <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-6 max-w-sm w-full space-y-4">
                <h3 className="text-lg font-semibold text-zinc-100">Clear &quot;{clearTarget.label}&quot;?</h3>
                <p className="text-sm text-zinc-400">
                  This removes all {clearTarget.entryCount} stored {clearTarget.entryCount === 1 ? 'entry' : 'entries'} for{' '}
                  <span className="text-zinc-200 font-medium">{clearTarget.label}</span>. This cannot be undone.
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={handleConfirmClearKey}
                    className="flex-1 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-sm font-medium text-white transition-colors"
                  >
                    Clear
                  </button>
                  <button
                    onClick={() => setClearTarget(null)}
                    className="flex-1 px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Onboarding tour card (#746) */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Getting Started Tour</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Replay the first-time walkthrough covering adding a contract, configuring alert rules, and testing a webhook.
            </p>
          </div>
          <button
            type="button"
            onClick={handleReplayTour}
            disabled={tour.showTour}
            className="px-4 py-2 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {tour.showTour ? 'Tour already active' : 'Replay getting-started tour'}
          </button>
        </div>

        <TemplateLibrary />
      </div>
    </>
  )
}

function StorageUsageCard({ usage }: { usage: { usedBytes: number; quotaBytes: number } | null }) {
  const ratio = usage && usage.quotaBytes > 0 ? Math.min(1, usage.usedBytes / usage.quotaBytes) : 0
  const band = usage ? getQuotaBand(usage.usedBytes, usage.quotaBytes) : 'ok'
  const barClass = band === 'critical' ? 'bg-red-500' : band === 'warning' ? 'bg-amber-500' : 'bg-indigo-500'

  return (
    <div id="storage" className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4 scroll-mt-20">
      <div>
        <h2 className="text-lg font-semibold text-zinc-100">Storage Usage</h2>
        <p className="text-sm text-zinc-500 mt-1">
          Browser storage used by TxWatch for contracts, alerts and settings.
        </p>
      </div>
      {usage ? (
        <>
          <div
            role="progressbar"
            aria-label="Storage usage"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(ratio * 100)}
            className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden"
          >
            <div className={`h-full ${barClass}`} style={{ width: `${ratio * 100}%` }} />
          </div>
          <p className="text-sm text-zinc-400">
            {Math.round(ratio * 100)}% of about {(usage.quotaBytes / (1024 * 1024)).toFixed(0)} MB used
          </p>
        </>
      ) : null}
    </div>
  )
}
