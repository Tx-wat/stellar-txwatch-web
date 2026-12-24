'use client'

/**
 * AlertHeatmap — 30-day (or configurable) alert activity grid.
 *
 * ## Timezone behaviour
 * Alert timestamps are Unix milliseconds produced by the txwatch-core engine,
 * which always uses UTC.  All date bucketing in this component and in the
 * underlying `getDailyAlertCounts` helper therefore uses UTC methods
 * (`getUTCFullYear`, `getUTCDate`, etc.) so that a bucket labelled
 * "2024-01-15" always covers the UTC calendar day
 * 2024-01-15T00:00:00Z – 2024-01-15T23:59:59.999Z, regardless of the
 * viewer's local timezone.
 *
 * Tooltip dates are formatted with `timeZone: 'UTC'` for the same reason —
 * constructing the display date from the YYYY-MM-DD key via `Date.UTC` avoids
 * the browser reinterpreting midnight as a local timestamp and shifting the
 * displayed day by one for users behind UTC.
 */

import { useMemo, useState } from 'react'
import { AlertPayload } from '@/types'
import { getAlerts } from '@/lib/storage'
import { selectDailyAlertBuckets, type DailyAlertBucket } from '@/lib/alertSelectors'

export type HeatmapGranularity = 'daily' | 'hourly'

export interface AlertHeatmapProps {
  alerts?: AlertPayload[]
  contractId?: string
  days?: number
  className?: string
}

/**
 * Hourly bucket shape.  Mirrors `DailyAlertCount` but keyed by an ISO-ish
 * UTC hour key ("YYYY-MM-DDTHH") so buckets stay unambiguous across DST.
 */
export interface HourlyAlertCount {
  date: string
  count: number
}

const HOURLY_WINDOW_HOURS = 48
const INTENSITY_LEVELS = 4
=======

/**
 * Formats a "YYYY-MM-DD" UTC date key for display.
 *
 * The key always represents a UTC calendar day, so we construct the Date with
 * `Date.UTC` to avoid the browser reinterpreting it in the local timezone
 * (which would shift the displayed date by one day for users behind UTC).
 */
function formatTooltipDate(dateStr: string): string {
  try {
    const [year, month, day] = dateStr.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    })
  } catch {
    return dateStr
  }
}

/**
 * Formats a "YYYY-MM-DDTHH" UTC hour key for display.
 */
function formatTooltipHour(hourKey: string): string {
  try {
    const [datePart, hourPart] = hourKey.split('T')
    const [year, month, day] = datePart.split('-').map(Number)
    const hour = Number(hourPart)
    const date = new Date(Date.UTC(year, month - 1, day, hour))
    const dateLabel = date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    })
    const hourLabel = `${String(date.getUTCHours()).padStart(2, '0')}:00 UTC`
    return `${dateLabel}, ${hourLabel}`
  } catch {
    return hourKey
  }
}

/**
 * Maps a bucket count onto an intensity level (0 = empty/neutral, 1..4 = scale)
 * relative to the observed [0, max] range rather than fixed thresholds.
 */
function getLevel(count: number, maxCount: number): number {
  if (count <= 0) return 0
  if (maxCount <= 0) return 1
  const ratio = count / maxCount
  const level = Math.ceil(ratio * INTENSITY_LEVELS)
  return Math.min(INTENSITY_LEVELS, Math.max(1, level))
}

function getColorClass(level: number): string {
  switch (level) {
    case 0:
      // 0 alerts: lighter / neutral background
      return 'bg-zinc-800/80 border-zinc-700/50 hover:border-zinc-500'
    case 1:
      return 'bg-emerald-950 border-emerald-900/80 hover:border-emerald-700'
    case 2:
      return 'bg-emerald-800 border-emerald-700/80 hover:border-emerald-500'
    case 3:
      return 'bg-emerald-600 border-emerald-500/80 hover:border-emerald-400'
    case 4:
    default:
      // Highest activity: darker / saturated green
      return 'bg-emerald-400 border-emerald-300 hover:border-emerald-200'
  }
}

/**
 * Computes trailing hourly buckets (UTC) from alert timestamps.
 * Buckets are ordered oldest -> newest and cover the trailing window.
 */
function getHourlyAlertCounts(
  alerts: AlertPayload[],
  hours: number,
  now: number = Date.now()
): HourlyAlertCount[] {
  const endHour = Math.floor(now / 3_600_000) * 3_600_000
  const startHour = endHour - (hours - 1) * 3_600_000
  const buckets = new Map<string, number>()

  for (let i = 0; i < hours; i++) {
    const ts = startHour + i * 3_600_000
    buckets.set(hourKeyFromMs(ts), 0)
  }

  for (const alert of alerts) {
    const ts = typeof alert.timestamp === 'number' ? alert.timestamp : Date.parse(String(alert.timestamp))
    if (!Number.isFinite(ts)) continue
    if (ts < startHour || ts >= endHour + 3_600_000) continue
    const key = hourKeyFromMs(ts)
    if (buckets.has(key)) {
      buckets.set(key, (buckets.get(key) ?? 0) + 1)
    }
  }

  return Array.from(buckets.entries()).map(([date, count]) => ({ date, count }))
}

function hourKeyFromMs(ts: number): string {
  const d = new Date(ts)
  const year = d.getUTCFullYear()
  const month = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  const hour = String(d.getUTCHours()).padStart(2, '0')
  return `${year}-${month}-${day}T${hour}`
}

export default function AlertHeatmap({
  alerts,
  contractId,
  days = 30,
  className = '',
}: AlertHeatmapProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const [granularity, setGranularity] = useState<HeatmapGranularity>('daily')

  const dailyCounts: DailyAlertBucket[] = useMemo(() => {
    if (alerts !== undefined) {
      return selectDailyAlertBuckets(alerts, days)
    }
    if (contractId) {
      return selectDailyAlertBuckets(getAlerts(contractId), days)
    }
    return selectDailyAlertBuckets([], days)
  }, [alerts, contractId, days])

  const hourlyCounts: HourlyAlertCount[] = useMemo(() => {
    if (alerts !== undefined) {
      return getHourlyAlertCounts(alerts, HOURLY_WINDOW_HOURS)
    }
    return getHourlyAlertCounts([], HOURLY_WINDOW_HOURS)
  }, [alerts])

  const buckets: Array<{ key: string; count: number }> = useMemo(() => {
    if (granularity === 'hourly') {
      return hourlyCounts.map((b) => ({ key: b.date, count: b.count }))
    }
    return dailyCounts.map((b) => ({ key: b.date, count: b.count }))
  }, [granularity, dailyCounts, hourlyCounts])

  const totalAlerts = useMemo(() => {
    return buckets.reduce((sum, item) => sum + item.count, 0)
  }, [buckets])

  const maxCount = useMemo(() => {
    return buckets.reduce((max, item) => (item.count > max ? item.count : max), 0)
  }, [buckets])

  const formatBucket = (key: string): string =>
    granularity === 'hourly' ? formatTooltipHour(key) : formatTooltipDate(key)

  const firstDate = buckets[0]?.key ? formatBucket(buckets[0].key) : ''
  const lastDate = buckets[buckets.length - 1]?.key
    ? formatBucket(buckets[buckets.length - 1].key)
    : ''

  const windowLabel =
    granularity === 'hourly'
      ? `over the past ${HOURLY_WINDOW_HOURS} hours`
      : `over the past ${days} days`

  const gridAriaLabel =
    granularity === 'hourly'
      ? `${HOURLY_WINDOW_HOURS}-hour alert activity heatmap`
      : `${days}-day alert activity heatmap`

  const legendTitles = useMemo(() => {
    const titles: string[] = ['No alerts']
    for (let level = 1; level <= INTENSITY_LEVELS; level++) {
      const lower = Math.ceil(((level - 1) / INTENSITY_LEVELS) * maxCount) + (level === 1 ? 0 : 1)
      const upper = Math.ceil((level / INTENSITY_LEVELS) * maxCount)
      if (maxCount === 0) {
        titles.push('No alerts')
      } else if (lower >= upper) {
        titles.push(`${upper} ${upper === 1 ? 'alert' : 'alerts'}`)
      } else {
        titles.push(`${lower}-${upper} alerts`)
      }
    }
    return titles
  }, [maxCount])

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Header with summary, granularity toggle & legend */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-400">
        <div className="flex items-center gap-2">
          <span>
            <span className="font-medium text-zinc-200">
              {totalAlerts} {totalAlerts === 1 ? 'alert' : 'alerts'}
            </span>{' '}
            {windowLabel}
          </span>
          <div
            role="group"
            aria-label="Heatmap granularity"
            className="inline-flex rounded-md border border-zinc-700 overflow-hidden"
          >
            <button
              type="button"
              aria-pressed={granularity === 'daily'}
              onClick={() => {
                setGranularity('daily')
                setHoveredIndex(null)
              }}
              className={`px-2 py-0.5 text-[11px] transition-colors ${
                granularity === 'daily'
                  ? 'bg-zinc-700 text-zinc-100'
                  : 'bg-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Daily
            </button>
            <button
              type="button"
              aria-pressed={granularity === 'hourly'}
              onClick={() => {
                setGranularity('hourly')
                setHoveredIndex(null)
              }}
              className={`px-2 py-0.5 text-[11px] transition-colors ${
                granularity === 'hourly'
                  ? 'bg-zinc-700 text-zinc-100'
                  : 'bg-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Hourly
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1.5 self-end sm:self-auto">
          <span className="text-[11px] text-zinc-500">Less</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <span
              key={level}
              className={`w-3 h-3 rounded-[2px] border ${getColorClass(level)}`}
              title={legendTitles[level]}
            />
          ))}
          <span className="text-[11px] text-zinc-500">More</span>
        </div>
      </div>

      {/* Activity grid of squares */}
      <div className="overflow-x-auto pb-1 pt-1">
        <div
          role="grid"
          aria-label={gridAriaLabel}
          className="flex items-center justify-between gap-1.5 min-w-[480px]"
        >
          {buckets.map((bucket, idx) => {
            const formattedDate = formatBucket(bucket.key)
            const countLabel = `${bucket.count} ${bucket.count === 1 ? 'alert' : 'alerts'}`
            const emptyLabel =
              granularity === 'hourly'
                ? 'No alerts in this hour'
                : 'No alerts in this day'
            const tooltipText =
              bucket.count === 0
                ? `${emptyLabel} (${formattedDate})`
                : `${countLabel} on ${formattedDate}`
            const level = getLevel(bucket.count, maxCount)

            return (
              <div
                key={bucket.key}
                tabIndex={0}
                role="gridcell"
                aria-label={tooltipText}
                title={tooltipText}
                data-date={bucket.key}
                data-count={bucket.count}
                data-level={level}
                data-empty={bucket.count === 0 ? 'true' : 'false'}
                onMouseEnter={() => setHoveredIndex(idx)}
                onMouseLeave={() => setHoveredIndex(null)}
                onFocus={() => setHoveredIndex(idx)}
                onBlur={() => setHoveredIndex(null)}
                className={`relative flex-1 aspect-square min-w-[13px] max-w-[28px] rounded-[3px] border transition-all duration-150 cursor-pointer focus:outline-none focus:ring-1 focus:ring-indigo-400 hover:scale-125 hover:z-20 ${getColorClass(
                  level
                )}`}
              >
                {hoveredIndex === idx && (
                  <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2.5 py-1.5 bg-zinc-800 border border-zinc-700 rounded-lg text-xs text-zinc-100 shadow-xl whitespace-nowrap z-30 pointer-events-none animate-fade-in">
                    <p className="font-semibold text-zinc-100">
                      {bucket.count === 0 ? emptyLabel : countLabel}
                    </p>
                    <p className="text-[10px] text-zinc-400">{formattedDate}</p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Live region announces the hovered/focused cell's count for screen readers (issue #628) */}
      <div className="sr-only" role="status" aria-live="polite">
        {hoveredIndex !== null && buckets[hoveredIndex]
          ? buckets[hoveredIndex].count === 0
            ? `${granularity === 'hourly' ? 'No alerts in this hour' : 'No alerts in this day'} (${formatBucket(buckets[hoveredIndex].key)})`
            : `${buckets[hoveredIndex].count} ${buckets[hoveredIndex].count === 1 ? 'alert' : 'alerts'} on ${formatBucket(buckets[hoveredIndex].key)}`
          : ''}
      </div>

      {/* Date range footer */}
      <div className="flex justify-between items-center text-[11px] text-zinc-500 pt-0.5">
        <span>{firstDate}</span>
        <span>
          {granularity === 'hourly' ? `Latest (${lastDate})` : `Today (${lastDate})`}
        </span>
      </div>
    </div>
  )
}
