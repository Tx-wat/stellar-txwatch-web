'use client'

import { useWalletConnection, type WalletState } from '@/hooks/useWalletConnection'

const STATUS_CONFIG: Record<WalletState, { color: string; label: string }> = {
  connected: { color: 'bg-emerald-500', label: 'Connected' },
  'network-mismatch': { color: 'bg-amber-500', label: 'Custom network' },
  disconnected: { color: 'bg-amber-500', label: 'Disconnected' },
  locked: { color: 'bg-red-500', label: 'Locked' },
  undetected: { color: 'bg-zinc-600', label: 'Unavailable' },
  error: { color: 'bg-red-500', label: 'Error' },
}

// A rejected request is a permission problem, not a failure of the wallet itself.
const BLOCKED_CONFIG = { color: 'bg-amber-500', label: 'Blocked' }

interface WalletStatusBadgeProps {
  /** Overridable in tests; production uses the standard five-second interval. */
  pollIntervalMs?: number
}

export default function WalletStatusBadge({ pollIntervalMs }: WalletStatusBadgeProps) {
  const { state, error } = useWalletConnection(pollIntervalMs)
  const config =
    state === 'error' && error?.code === 'request-rejected' ? BLOCKED_CONFIG : STATUS_CONFIG[state]

  return (
    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-800">
      <span
        className={`w-1.5 h-1.5 rounded-full ${config.color}`}
        aria-hidden="true"
        data-testid="wallet-status-dot"
      />
      <span className="text-xs text-zinc-400" role="status" aria-live="polite">
        {config.label}
      </span>
    </div>
  )
}
