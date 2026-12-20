'use client'

import { useEffect, useRef, useState } from 'react'
import { getApiKey, setApiKey, clearApiKey, getSettings, saveSettings } from '@/lib/storage'
import { EXPLORERS, ExplorerId } from '@/lib/stellar'
import { useTranslation } from '@/lib/i18n/LocaleProvider'
import Toast from '@/components/Toast'

type TestStatus = 'idle' | 'testing' | 'ok' | 'error'

type ConnectionResult =
  | { kind: 'connected'; status: number }
  | { kind: 'server-error'; status: number }
  | { kind: 'failed'; reason: string }

// Technical identifiers shown verbatim inside translated sentences.
const API_KEY_STORAGE_NAME = 'txwatch_api_key'
const HEALTH_ENDPOINT = '/health'

/** Ping the configured backend's health endpoint with the current API key. */
async function pingBackend(baseUrl: string, signal?: AbortSignal): Promise<ConnectionResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const apiKey = getApiKey()
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`

  try {
    const root = baseUrl.replace(/\/$/, '')
    let res = await fetch(`${root}${HEALTH_ENDPOINT}`, { headers, signal })
    if (res.status === 404) {
      res = await fetch(root, { headers, signal })
    }
    return res.ok
      ? { kind: 'connected', status: res.status }
      : { kind: 'server-error', status: res.status }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err
    return { kind: 'failed', reason: err instanceof Error ? err.message : String(err) }
  }
}

export default function SettingsPage() {
  const { t, tRich } = useTranslation()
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

  // Hydrate stored key and settings on client mount
  useEffect(() => {
    const stored = getApiKey()
    if (stored) {
      setApiKeyState(stored)
      setInputKey(stored)
    }
    const settings = getSettings() as ReturnType<typeof getSettings> & {
      soundNotification?: boolean
      pushNotification?: boolean
    }
    setExplorerState(settings.explorer)
    setSoundEnabled(Boolean(settings.soundNotification))
    setPushEnabled(Boolean(settings.pushNotification))
    setMounted(true)
  }, [])

  // Cancel any in-flight connection test on unmount
  useEffect(() => () => testAbortRef.current?.abort(), [])

  function maskKey(key: string): string {
    if (key.length <= 8) return '•'.repeat(key.length)
    return key.slice(0, 4) + '•'.repeat(key.length - 8) + key.slice(-4)
  }

  function describeConnection(result: ConnectionResult): string {
    switch (result.kind) {
      case 'connected':
        return t('settings.test.result.connected', { status: result.status })
      case 'server-error':
        return t('settings.test.result.serverError', { status: result.status })
      case 'failed':
        return t('settings.test.result.failed', { reason: result.reason })
    }
  }

  function handleSave() {
    const trimmed = inputKey.trim()
    if (!trimmed) {
      setToast({ message: t('settings.apiKey.toast.empty'), type: 'error' })
      return
    }
    setSaving(true)
    setApiKey(trimmed)
    setApiKeyState(trimmed)
    setSaving(false)
    setEditing(false)
    setTestStatus('idle')
    setTestMessage(null)
    setToast({ message: t('settings.apiKey.toast.saved'), type: 'success' })
  }

  function handleClear() {
    clearApiKey()
    setApiKeyState('')
    setInputKey('')
    setRevealed(false)
    setEditing(false)
    setTestStatus('idle')
    setTestMessage(null)
    setToast({ message: t('settings.apiKey.toast.cleared'), type: 'success' })
  }

  function handleCancelEdit() {
    setInputKey(apiKey)
    setEditing(false)
  }

  async function handleTestConnection() {
    const baseUrl = process.env.NEXT_PUBLIC_API_URL
    if (!baseUrl) {
      setTestStatus('error')
      setTestMessage(t('settings.test.notConfigured'))
      return
    }
    testAbortRef.current?.abort()
    const controller = new AbortController()
    testAbortRef.current = controller

    setTestStatus('testing')
    setTestMessage(null)

    try {
      const result = await pingBackend(baseUrl, controller.signal)
      setTestStatus(result.kind === 'connected' ? 'ok' : 'error')
      setTestMessage(describeConnection(result))
    } catch (err) {
      setTestStatus('error')
      setTestMessage(err instanceof Error ? err.message : t('settings.test.result.failedGeneric'))
    }
  }

  function handleSaveExplorer(id: ExplorerId) {
    setExplorerState(id)
    saveSettings({ explorer: id })
    setToast({ message: t('settings.explorer.toast.saved'), type: 'success' })
  }

  if (!mounted) return null

  return (
    <>
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      <div className="max-w-2xl mx-auto space-y-8">
        <div>
          <h1 className="text-2xl font-bold text-zinc-100">{t('settings.title')}</h1>
          <p className="text-sm text-zinc-500 mt-1">{t('settings.subtitle')}</p>
        </div>

        {/* API Mode banner */}
        <div className={`rounded-lg border px-4 py-3 text-sm ${
          apiConfigured
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
            : 'bg-amber-500/10 border-amber-500/20 text-amber-400'
        }`}>
          {apiConfigured ? t('settings.banner.active') : t('settings.banner.inactive')}
        </div>

        {/* API Key card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">{t('settings.apiKey.title')}</h2>
            <p className="text-sm text-zinc-500 mt-1">
              {tRich('settings.apiKey.description', {
                storageKey: <code className="text-zinc-400 font-mono">{API_KEY_STORAGE_NAME}</code>,
              })}
            </p>
          </div>

          {apiKey && !editing ? (
            <>
              {/* Display saved key */}
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1.5">{t('settings.apiKey.current')}</label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2.5 text-sm font-mono text-zinc-100 overflow-x-auto">
                    {revealed ? apiKey : maskKey(apiKey)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRevealed((r) => !r)}
                    className="px-3 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors whitespace-nowrap"
                    aria-label={revealed ? t('settings.apiKey.hideLabel') : t('settings.apiKey.revealLabel')}
                  >
                    {revealed ? t('settings.apiKey.hide') : t('settings.apiKey.reveal')}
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
                  {t('settings.apiKey.replace')}
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="px-4 py-2 rounded-lg border border-red-700 hover:border-red-500 text-sm text-red-400 hover:text-red-300 transition-colors"
                >
                  {t('settings.apiKey.clear')}
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Input new key */}
              <div>
                <label className="block text-sm font-medium text-zinc-300 mb-1.5">
                  {apiKey ? t('settings.apiKey.newLabel') : t('settings.apiKey.enterLabel')}
                </label>
                <input
                  type={revealed ? 'text' : 'password'}
                  placeholder={t('settings.apiKey.placeholder')}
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
                  {saving ? t('settings.apiKey.saving') : t('settings.apiKey.save')}
                </button>
                {apiKey && (
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="px-4 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    {t('settings.apiKey.cancel')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRevealed((r) => !r)}
                  className="px-3 py-2.5 rounded-lg border border-zinc-700 hover:border-zinc-500 text-sm text-zinc-300 hover:text-zinc-100 transition-colors"
                >
                  {revealed ? t('settings.apiKey.hide') : t('settings.apiKey.reveal')}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Explorer Preference card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">{t('settings.explorer.title')}</h2>
            <p className="text-sm text-zinc-500 mt-1">{t('settings.explorer.description')}</p>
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
                <p className="text-sm font-medium">{t(`settings.explorer.option.${e.id}.name`)}</p>
                <p className="text-xs text-zinc-500 mt-0.5">{t(`settings.explorer.option.${e.id}.description`)}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Test Connection card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">{t('settings.test.title')}</h2>
            <p className="text-sm text-zinc-500 mt-1">
              {tRich('settings.test.description', {
                endpoint: <code className="text-zinc-400 font-mono">{HEALTH_ENDPOINT}</code>,
              })}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testStatus === 'testing' || !apiKey}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-white transition-colors"
            >
              {testStatus === 'testing' ? t('settings.test.testing') : t('settings.test.button')}
            </button>

            {testStatus === 'ok' && (
              <span className="inline-flex items-center gap-1.5 text-sm text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {t('settings.test.connected')}
              </span>
            )}
            {testStatus === 'error' && (
              <span className="inline-flex items-center gap-1.5 text-sm text-red-400">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                {t('settings.test.failed')}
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
            <p className="text-xs text-zinc-500">{t('settings.test.needsKey')}</p>
          )}
        </div>

        {/* Sound Notification card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">{t('settings.sound.title')}</h2>
            <p className="text-sm text-zinc-500 mt-1">{t('settings.sound.description')}</p>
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
              aria-label={t('settings.sound.label')}
            />
            <span className="text-sm text-zinc-300">{t('settings.sound.label')}</span>
          </label>
        </div>

        {/* Push Notification card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-100">{t('settings.push.title')}</h2>
            <p className="text-sm text-zinc-500 mt-1">{t('settings.push.description')}</p>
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
              aria-label={t('settings.push.label')}
            />
            <span className="text-sm text-zinc-300">{t('settings.push.label')}</span>
          </label>
        </div>
      </div>
    </>
  )
}
