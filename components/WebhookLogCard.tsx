'use client'

import React from 'react'
import { AlertPayload, Network } from '@/types'
import { explorerTxUrl, truncateId } from '@/lib/stellar'
import AlertRuleBadge from './AlertRuleBadge'
import CopyButton from './CopyButton'

export interface WebhookLogCardProps {
  alert: AlertPayload
  network: Network
  formattedTime: string
  formattedLatency?: string
  onViewPayload?: (alert: AlertPayload) => void
}

export function WebhookLogCard({
  alert,
  network,
  formattedTime,
  formattedLatency,
  onViewPayload,
}: WebhookLogCardProps) {
  const isFailed = alert.delivery_status === 'failed'

  return (
    <article
      className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4 space-y-3"
      aria-label={`Alert ${alert.rule_triggered} at ${formattedTime}`}
      data-testid="webhook-log-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Time</p>
          <p className="text-sm text-zinc-300">{formattedTime}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Status</p>
          {isFailed ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-red-500/10 text-red-400 border border-red-500/30">
              Failed
            </span>
          ) : (
            <span className="text-xs text-emerald-400">OK</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Rule</p>
          <AlertRuleBadge type={alert.rule_triggered} name={alert.rule_name} />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Function</p>
          <p className="font-mono text-zinc-200 break-words">{alert.function_name ?? 'N/A'}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Amount</p>
          <p className="font-mono text-zinc-200">{alert.amount !== undefined ? `${alert.amount} XLM` : '—'}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Latency</p>
          <p className="text-xs text-zinc-400 font-mono">{formattedLatency ?? '—'}</p>
        </div>
      </div>

      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wide text-zinc-500">Tx Hash</p>
        <div className="flex items-center gap-1.5 min-w-0">
          <a
            href={explorerTxUrl(alert.network ?? network, alert.transaction_hash)}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-indigo-400 hover:text-indigo-300 truncate text-sm"
            title={alert.transaction_hash}
          >
            {truncateId(alert.transaction_hash)}
          </a>
          <CopyButton value={alert.transaction_hash} label="Copy transaction hash" />
        </div>
      </div>

      {onViewPayload && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => onViewPayload(alert)}
            className="px-3 py-1.5 rounded-lg border border-zinc-700 text-xs text-zinc-300 hover:text-zinc-100 hover:border-zinc-500 transition-colors"
            aria-label="View payload"
          >
            View Payload
          </button>
        </div>
      )}
    </article>
  )
}

export default WebhookLogCard
