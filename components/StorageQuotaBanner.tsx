'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { getStorageUsage } from '@/lib/storage'
import {
  dismissQuotaBand,
  getDismissedBand,
  getQuotaBand,
  shouldShowQuotaBanner,
  type QuotaBand,
} from '@/lib/storageQuota'

type AlertBand = Exclude<QuotaBand, 'ok'>

const COPY: Record<AlertBand, { title: string; tone: string; text: string }> = {
  warning: {
    title: 'Local storage is filling up',
    tone: 'border-amber-800 bg-amber-900/20 text-amber-300',
    text: 'Writes will start failing once storage is full. Clear old alerts or export and prune before that happens.',
  },
  critical: {
    title: 'Local storage is almost full',
    tone: 'border-red-800 bg-red-900/20 text-red-300',
    text: 'New contracts, alerts or settings may fail to save. Free up space now.',
  },
}

/**
 * Dismissible quota warning on the dashboard. Usage is read once on mount, so
 * nothing polls. Dismissal is stored per band and only a higher band re-shows it.
 */
export default function StorageQuotaBanner() {
  const [band, setBand] = useState<QuotaBand>('ok')
  const [dismissed, setDismissed] = useState<QuotaBand | null>(null)

  useEffect(() => {
    const { usedBytes, quotaBytes } = getStorageUsage()
    setBand(getQuotaBand(usedBytes, quotaBytes))
    setDismissed(getDismissedBand())
  }, [])

  if (!shouldShowQuotaBanner(band, dismissed)) return null
  const alertBand = band as AlertBand
  const copy = COPY[alertBand]

  function handleDismiss() {
    dismissQuotaBand(alertBand)
    setDismissed(alertBand)
  }

  return (
    <div
      role="status"
      data-testid="storage-quota-banner"
      className={`rounded-xl border p-4 ${copy.tone}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium">{copy.title}</p>
          <p className="mt-1 text-sm opacity-90">{copy.text}</p>
          <div className="mt-2 flex flex-wrap gap-4 text-sm underline">
            <Link href="/settings#storage" className="hover:opacity-80">
              Review storage usage
            </Link>
            <Link href="/contracts?filter=alerts" className="hover:opacity-80">
              Review alert history
            </Link>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss storage warning"
          className="shrink-0 rounded px-2 py-1 text-xs hover:bg-white/10"
        >
          Dismiss
        </button>
      </div>
    </div>
  )
}
