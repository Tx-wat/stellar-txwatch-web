/**
 * Route-level loading state for the global alerts feed.
 *
 * Mirrors the alerts page layout (header, filters + stats, feed rows) so the
 * route feels instant during seeded-storage reads and selector computation.
 */
export default function AlertsLoading() {
  return (
    <div
      className="space-y-8 animate-pulse"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading alerts"
    >
      <span className="sr-only">Loading alerts…</span>

      {/* Header */}
      <div className="flex items-center justify-between" aria-hidden="true">
        <div className="space-y-2">
          <div className="h-7 w-44 bg-zinc-800 rounded" />
          <div className="h-4 w-72 bg-zinc-800 rounded" />
        </div>
        <div className="h-10 w-32 bg-zinc-800 rounded-lg" />
      </div>

      {/* Filters + stats */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4" aria-hidden="true">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="h-10 flex-1 bg-zinc-800 rounded-lg" />
          <div className="h-10 w-40 bg-zinc-800 rounded-lg" />
          <div className="h-10 w-44 bg-zinc-800 rounded-lg" />
          <div className="h-10 w-36 bg-zinc-800 rounded-lg" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="bg-zinc-800 rounded-lg p-3 space-y-2">
              <div className="h-7 w-10 bg-zinc-700 rounded" />
              <div className="h-3 w-20 bg-zinc-700 rounded" />
            </div>
          ))}
        </div>
      </div>

      {/* Alert feed rows */}
      <div className="space-y-4" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-zinc-800" />
                <div className="min-w-0 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="h-4 w-32 bg-zinc-800 rounded" />
                    <div className="h-5 w-16 bg-zinc-800 rounded-full" />
                  </div>
                  <div className="h-3 w-56 bg-zinc-800 rounded" />
                </div>
              </div>
              <div className="flex gap-6">
                <div className="space-y-2">
                  <div className="h-4 w-24 bg-zinc-800 rounded" />
                  <div className="h-3 w-16 bg-zinc-800 rounded" />
                </div>
                <div className="space-y-2 text-right">
                  <div className="h-4 w-28 bg-zinc-800 rounded" />
                  <div className="h-3 w-20 bg-zinc-800 rounded" />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
