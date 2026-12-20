'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useWalletConnection } from '@/hooks/useWalletConnection'

interface FreighterConnectProps {
  className?: string
  onConnect?: (publicKey: string) => void
  /** Overridable in tests; production uses the standard five-second interval. */
  pollIntervalMs?: number
}

export default function FreighterConnect({
  onConnect,
  className = '',
  pollIntervalMs,
}: FreighterConnectProps) {
  const {
    publicKey,
    isConnected,
    isNetworkMismatch,
    connecting,
    error,
    connect,
    disconnect,
  } = useWalletConnection(pollIntervalMs)
  // A missing extension is only worth an alert once the user has tried to connect.
  const [attempted, setAttempted] = useState(false)
  const notifiedKey = useRef<string | null>(null)

  const connectedKey = isConnected ? publicKey : null

  const notify = useCallback(
    (key: string) => {
      if (notifiedKey.current === key) return
      notifiedKey.current = key
      onConnect?.(key)
    },
    [onConnect]
  )

  useEffect(() => {
    if (connectedKey) notify(connectedKey)
    else notifiedKey.current = null
  }, [connectedKey, notify])

  async function handleConnect() {
    setAttempted(true)
    const result = await connect()
    if (result.ok) {
      notify(result.publicKey)
    } else if (result.error.code === 'extension-missing') {
      window.open('https://www.freighter.app/', '_blank')
    }
  }

  const visibleError = error && (error.code !== 'extension-missing' || attempted) ? error : null

  if (connectedKey) {
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" aria-hidden="true" />
        <span className="text-sm text-zinc-300 font-mono">
          {connectedKey.slice(0, 4)}…{connectedKey.slice(-4)}
        </span>
        {isNetworkMismatch && (
          <span className="text-xs text-amber-400" role="status">
            Wallet is on a custom network
          </span>
        )}
        <button
          type="button"
          onClick={disconnect}
          className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
        >
          Disconnect
        </button>
      </div>
    )
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={handleConnect}
        disabled={connecting}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-medium text-white transition-colors"
      >
        {connecting ? (
          <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
        ) : (
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"
            />
          </svg>
        )}
        Connect Freighter
      </button>
      {visibleError && (
        <p className="mt-2 text-xs text-red-400" role="alert">
          {visibleError.message}
          {visibleError.code === 'extension-missing' && (
            <>
              {' '}
              <a
                href="https://www.freighter.app/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-red-300"
              >
                Install Freighter
              </a>
            </>
          )}
        </p>
      )}
    </div>
  )
}
