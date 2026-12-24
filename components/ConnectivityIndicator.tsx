'use client'

import { useIsOffline } from '@/hooks/useConnectivity'

/**
 * Slim header indicator shown only while offline. Network-dependent actions
 * are disabled with an explanation; local-storage actions keep working.
 */
export default function ConnectivityIndicator() {
  const offline = useIsOffline()
  if (!offline) return null

  const title = 'You are offline. Changes save locally; network actions are paused until you reconnect.'
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-1.5 text-xs font-medium text-amber-400"
      title={title}
    >
      <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" aria-hidden="true" />
      Offline
      <span className="sr-only">{title}</span>
    </div>
  )
}
