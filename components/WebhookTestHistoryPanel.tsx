'use client'

import { useState } from 'react'
import type { WebhookTestOutcome } from '@/lib/webhookTestHistory'
import { outcomesToCopyPayload } from '@/lib/webhookTestHistory'

interface WebhookTestHistoryPanelProps {
  /** Retained outcomes, newest first. */
  outcomes: WebhookTestOutcome[]
}

/** Lists the last test-webhook runs for a contract, with a secret-free copy action. */
export default function WebhookTestHistoryPanel({ outcomes }: WebhookTestHistoryPanelProps) {
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(outcomesToCopyPayload(outcomes))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section
      aria-labelledby="webhook-test-history-heading"
      className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3"
    >
      <div className="flex items-center justify-between">
        <h3 id="webhook-test-history-heading" className="text-xs text-zinc-500 uppercase tracking-wider">
          Test history
        </h3>
        {outcomes.length > 0 && (
          <button
            type="button"
            onClick={handleCopy}
            className="px-2 py-0.5 rounded-md border border-zinc-700 hover:border-zinc-500 text-xs text-zinc-300 hover:text-zinc-100 transition-colors"
          >
            {copied ? 'Copied' : 'Copy raw'}
          </button>
        )}
      </div>

      {outcomes.length === 0 ? (
        <p className="text-sm text-zinc-500">No test runs yet. Send a test to see its result here.</p>
      ) : (
        <ol className="space-y-2">
          {outcomes.map((outcome) => (
            <li
              key={outcome.at}
              className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-300 space-y-1"
            >
              <div className="flex flex-wrap items-center gap-3">
                <time dateTime={new Date(outcome.at).toISOString()} className="text-zinc-400">
                  {new Date(outcome.at).toLocaleString()}
                </time>
                <span className={outcome.ok ? 'text-emerald-400' : 'text-red-400'}>
                  {outcome.status !== null ? `${outcome.status} ${outcome.ok ? 'OK' : 'Failed'}` : 'No response'}
                </span>
                {outcome.latencyMs !== null && (
                  <span className="text-zinc-500">{outcome.latencyMs} ms</span>
                )}
              </div>
              {outcome.error && <p className="text-red-400 break-words">{outcome.error}</p>}
              {outcome.bodyPreview && (
                <pre className="font-mono text-zinc-400 whitespace-pre-wrap break-all">
                  {outcome.bodyPreview}
                </pre>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
