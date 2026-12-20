'use client'

import { useContracts } from '@/hooks/useContracts'
import SyncIndicator from '@/components/SyncIndicator'

/**
 * Thin client component that lives in the header and displays the API sync
 * status badge when NEXT_PUBLIC_API_URL is configured.
 *
 * It passes `lastSyncedAt` down to SyncIndicator so the "Synced X ago" label
 * is always recalculated from the most recent successful sync — fixing the
 * stale time that persisted after a reconnect (#677).
 */
export default function HeaderSyncStatus() {
  const apiEnabled = !!process.env.NEXT_PUBLIC_API_URL
  const { syncStatus, lastSyncedAt } = useContracts()

  if (!apiEnabled) return null

  return <SyncIndicator status={syncStatus} lastSyncedAt={lastSyncedAt} />
}

export type LiveFeedState = 'live' | 'paused'

export interface LiveFeedIndicatorProps {
  state: LiveFeedState
  pendingCount?: number
  onToggle?: () => void
  className?: string
}

/**
 * Live/paused indicator for the alerts feed (#788). Mirrors the visual and
 * state conventions of HeaderSyncStatus/SyncIndicator so the feed's ingestion
 * state reads consistently with the header sync badge.
 */
export function LiveFeedIndicator({
  state,
  pendingCount = 0,
  onToggle,
  className,
}: LiveFeedIndicatorProps) {
  const isLive = state === 'live'
  const label = isLive ? 'Live' : 'Paused'
  const dotClass = isLive ? 'bg-green-500' : 'bg-yellow-500'
  const textClass = isLive ? 'text-green-700' : 'text-yellow-700'

  const content = (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-2 py-0.5 text-xs font-medium ${textClass} ${className ?? ''}`.trim()}
      data-testid="live-feed-indicator"
      data-state={state}
      aria-live="polite"
    >
      <span
        className={`inline-block h-2 w-2 rounded-full ${dotClass}`}
        aria-hidden="true"
      />
      <span>{label}</span>
      {pendingCount > 0 && (
        <span
          className="ml-0.5 rounded-full bg-blue-600 px-1.5 text-[10px] font-semibold text-white"
          data-testid="live-feed-pending-count"
        >
          {pendingCount}
        </span>
      )}
    </span>
  )

  if (!onToggle) return content

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={!isLive}
      aria-label={isLive ? 'Pause live updates' : 'Resume live updates'}
      className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-full"
    >
      {content}
    </button>
  )
}