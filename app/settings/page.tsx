'use client'

import { useEffect, useRef, useState } from 'react'
import { getApiKey, setApiKey, clearApiKey, getSettings, saveSettings } from '@/lib/storage'
import { testApiConnection } from '@/lib/api'
import { EXPLORERS, ExplorerId } from '@/lib/stellar'
import Toast from '@/components/Toast'

type TestStatus = 'idle' | 'testing' | 'ok' | 'error'

const DOCS_STRATEGY_PATH = '/docs/MOCK_API_STRATEGY.md'

/** Mask a stored credential so no secret material is ever rendered. */
function maskCredential(key: string): string {
  if (key.length <= 8) return '•'.repeat(key.length)
  return key.slice(0, 4) + '•'.repeat(key.length - 8) + key.slice(-4)
}

interface DataSourceState {
  apiConfigured: boolean
  hasKey: boolean
}

/** Derive the human-readable description of the active data source. */
function describeDataSource({ apiConfigured, hasKey }: DataSourceState): {
  title: string
  description: string
  syncScope: string
  settingsNote: string
} {
  if (apiConfigured && hasKey) {
    return {
      title: 'Backend API mode — authenticated',
      description:
        'Requests are sent to your configured txwatch-core API URL and authenticated with your stored API key.',
      syncScope:
        'Alerts, contracts and watchlists are shared with the backend and stay in sync across machines that use the same API URL and key.',
      settingsNote:
        'API key, explorer preference, sound and push notification settings all apply in this mode.',
    }
  }
  if (apiConfigured && !hasKey) {
    return {
      title: 'Backend API mode — no API key',
      description:
        'A backend API URL is configured, but no API key is stored in this browser. Requests will be sent unauthenticated and may be rejected.',
      syncScope:
        'Data is read from the backend, but writes may fail until you save an API key below.',
      settingsNote:
        'Explorer preference, sound and push notification settings apply; add an API key to authenticate requests.',
    }
  }
  if (!apiConfigured && hasKey) {
    return {
      title: 'Local mode — API key stored but unused',
      description:
        'NEXT_PUBLIC_API_URL is not set, so the app runs in local/mock mode. Your stored API key is kept in this browser but is not sent anywhere.',
      syncScope:
        'All data lives in this browser\u2019s localStorage only. It is not shared with other machines or browsers.',
      settingsNote:
        'Explorer preference, sound and push notification settings apply locally; the API key has no effect until API mode is enabled.',
    }
  }
  return {
    title: 'Local mode — localStorage only',
    description:
      'NEXT_PUBLIC_API_URL is not set and no API key is stored. The app runs entirely in local/mock mode with sample data.',
    syncScope:
      'All data lives in this browser\u2019s localStorage only. It is not shared with other machines or browsers.',
    settingsNote:
      'Explorer preference, sound and push notification settings apply locally.',
  }
}

export default function SettingsPage() {
  const [mounted, setMounted] = useState(false)
  const [apiKey, setApiKeyState] = useState('')
  const [inputKey, setInputKey] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)

  const [testStatus, setTestStatus] = useState<TestStatus>('idle')
  const [testMessage, setTestMessage] = useState<string | null>(null)
  const testAbortRef = useRef<AbortController | null>(null)

  const [explorer, setExplorerState] = useState<ExplorerId>('stellar-expert')
  const [soundEnabled, setSoundEnabled] = useState(false)
  const [pushEnabled, setPushEnabled] = useState(false)

  const apiConfigured = !!process.env.NEXT_PUBLIC_API_URL
  const hasKey = apiKey.length > 0
  const dataSource = describeDataSource({ apiConfigured, hasKey })

  // Hydrate stored key and settings on client mount
  useEffect(() => {
    const stored = getApiKey()
    if (stored) {
      setApiKeyState(stored)
      setInputKey(stored)
    }
    const settings = getSettings()
    setExplorerState(settings.explorer)
    setSoundEnabled(!!settings.soundNotification)
    setPushEnabled(!!settings.pushNotification)
    setMounted(true)
  }, [])

  // Cancel any in-flight connection test on unmount
  useEffect(() => () => testAbortRef.current?.abort(), [])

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
    setApiKey(trimmed)
    setApiKeyState(trimmed)
    setSaving(false)
    setEditing(false)
    setTestStatus('idle')
    setTestMessage(null)
    setToast({ message: 'API key saved', type: 'success' })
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

  if (!mounted) return null

  return (
    <>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <div className="max-w-2xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">Settings</h1>
          <p className="text-sm text-zinc-500 mt-1">Manage your API key for txwatch-core backend authentication</p>
        </div>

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

        {/* Data Source Explanation panel */}
        <section
          aria-label="Data source explanation"
          data-testid="data-source-panel"
          data-api-configured={apiConfigured ? 'true' : 'false'}
          data-key-present={hasKey ? 'true' : 'false'}
          className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4"
        >
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Data Source</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Where txwatch reads and stores your data, and which settings apply.
            </p>
          </div>

          <div className={`rounded-lg border px-4 py-3 ${
            apiConfigured
              ? 'bg-emerald-500/10 border-emerald-500/20'
              : 'bg-amber-500/10 border-amber-500/20'
          }`}>
            <p className={`text-sm font-medium ${apiConfigured ? 'text-emerald-400' : 'text-amber-400'}`}>
              {dataSource.title}
            </p>
            <p className="text-sm text-zinc-300 mt-1">{dataSource.description}</p>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5">
              <dt className="text-xs uppercase tracking-wide text-zinc-500">API base URL</dt>
              <dd className="mt-1 text-zinc-200" data-testid="data-source-api-url">
                {apiConfigured ? 'Configured (NEXT_PUBLIC_API_URL set)' : 'Not configured'}
              </dd>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2.5">
              <dt className="text-xs uppercase tracking-wide text-zinc-500">Credential</dt>
              <dd className="mt-1 font-mono text-zinc-200" data-testid="data-source-credential">
                {hasKey ? maskCredential(apiKey) : 'No API key stored'}
              </dd>
            </div>
          </dl>

          <div className="space-y-2 text-sm text-zinc-400">
            <p>
              <span className="text-zinc-300 font-medium">Sync scope: </span>
              {dataSource.syncScope}
            </p>
            <p>
              <span className="text-zinc-300 font-medium">Settings in this mode: </span>
              {dataSource.settingsNote}
            </p>
          </div>

          <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-4 py-3 text-sm text-zinc-400 space-y-1.5">
            <p className="text-zinc-300 font-medium">Enabling API mode</p>
            <ol className="list-decimal list-inside space-y-1">
              <li>
                Set <code className="text-zinc-300 font-mono">NEXT_PUBLIC_API_URL</code> in{' '}
                <code className="text-zinc-300 font-mono">.env.local</code> to your txwatch-core backend URL and restart the app.
              </li>
              <li>Enter your API key in the API Key card below and click Save Key.</li>
              <li>Use Test Connection to verify the backend is reachable with that key.</li>
            </ol>
          </div>

          <p className="text-sm text-zinc-400">
            Learn more in the{' '}
            <a
              href={DOCS_STRATEGY_PATH}
              className="text-indigo-400 hover:text-indigo-300 underline underline-offset-2"
            >
              mock vs. real API strategy docs
            </a>
            .
          </p>
        </section>

        {/* API Key card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">API Key</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Stored locally in your browser under <code className="text-zinc-400 font-mono">txwatch_api_key</code>.
              Sent as a Bearer token on every request to the txwatch-core API.
            </p>
          </div>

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
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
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
          <div>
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

        {/* Sound Notification card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Sound Notifications</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Play a short audio tone when a new alert arrives via WebSocket.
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
        </div>

        {/* Push Notification card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">Browser Push Notifications</h2>
            <p className="text-sm text-zinc-500 mt-1">
              Send a browser notification when a new alert arrives via WebSocket. Your browser will request permission on the first alert.
            </p>
          </div>
          <label className="inline-flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={pushEnabled}
              onChange={(e) => {
                setPushEnabled(e.target.checked)
                saveSettings({ pushNotification: e.target.checked })
              }}
              className="rounded border-zinc-700 bg-zinc-800 text-indigo-600 focus:ring-indigo-500 w-4 h-4"
              aria-label="Enable browser push notifications"
            />
            <span className="text-sm text-zinc-300">Enable browser push notifications</span>
          </label>
        </div>
      </div>
    </>
  )
}
