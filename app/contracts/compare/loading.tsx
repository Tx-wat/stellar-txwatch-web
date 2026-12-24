import WebhookLogSkeleton from '@/components/skeletons/WebhookLogSkeleton'

/**
 * Route-level loading state for the contract comparison page.
 *
 * Mirrors the compare layout (header, selectors, summary, diff/chart, split
 * alert-history panes) so navigation feels instant during storage reads.
 */
export default function CompareContractsLoading() {
  return (
    <div
      className="space-y-6 animate-pulse"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading contract comparison"
    >
      <span className="sr-only">Loading contract comparison…</span>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4" aria-hidden="true">
        <div className="space-y-2">
          <div className="h-4 w-36 bg-zinc-800 rounded" />
          <div className="h-7 w-56 bg-zinc-800 rounded" />
          <div className="h-4 w-80 bg-zinc-800 rounded" />
        </div>
        <div className="flex items-center gap-3">
          <div className="h-9 w-40 bg-zinc-800 rounded-lg" />
          <div className="h-9 w-28 bg-zinc-800 rounded-lg" />
        </div>
      </div>

      {/* Contract selectors */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" aria-hidden="true">
        {[0, 1].map((i) => (
          <div key={i} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="h-3 w-20 bg-zinc-800 rounded" />
              <div className="h-5 w-16 bg-zinc-800 rounded-full" />
            </div>
            <div className="h-10 w-full bg-zinc-800 rounded-lg" />
            <div className="flex items-center justify-between pt-1">
              <div className="h-3 w-28 bg-zinc-800 rounded" />
              <div className="h-3 w-20 bg-zinc-800 rounded" />
            </div>
          </div>
        ))}
      </div>

      {/* Shared timeline summary */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-lg px-4 py-2.5 flex items-center justify-between" aria-hidden="true">
        <div className="h-3 w-56 bg-zinc-800 rounded" />
        <div className="h-3 w-64 bg-zinc-800 rounded" />
      </div>

      {/* Rule comparison */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4" aria-hidden="true">
        <div className="h-5 w-40 bg-zinc-800 rounded" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[0, 1].map((col) => (
            <div key={col} className="space-y-2">
              <div className="h-3 w-28 bg-zinc-800 rounded" />
              <div className="h-7 w-full bg-zinc-800 rounded" />
              <div className="h-7 w-4/5 bg-zinc-800 rounded" />
            </div>
          ))}
        </div>
      </div>

      {/* Alert count comparison */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4" aria-hidden="true">
        <div className="h-5 w-52 bg-zinc-800 rounded" />
        <div className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="h-3 w-36 bg-zinc-800 rounded" />
              <div className="flex-1 bg-zinc-800 rounded-full h-3" />
              <div className="h-3 w-10 bg-zinc-800 rounded" />
            </div>
          ))}
        </div>
      </div>

      {/* Two-column alert history (split panes) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" data-testid="compare-skeleton-columns">
        {[0, 1].map((i) => (
          <div key={i} className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3" aria-hidden="true">
              <div className="h-5 w-36 bg-zinc-800 rounded" />
              <div className="h-3 w-16 bg-zinc-800 rounded" />
            </div>
            <WebhookLogSkeleton rows={4} />
          </div>
        ))}
      </div>
    </div>
  )
}
