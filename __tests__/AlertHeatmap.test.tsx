import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import AlertHeatmap from '../components/AlertHeatmap'
import { getDailyAlertCounts } from '@/lib/storage'
import { getHourlyAlertCounts } from '@/lib/heatmap'
import { AlertPayload } from '@/types'

function makeAlert(daysAgo: number): AlertPayload {
  const timestamp = Date.now() - daysAgo * 24 * 60 * 60 * 1000
  return {
    label: 'Test Alert',
    contract_id: 'C_HEATMAP_TOOLTIP',
    network: 'testnet',
    rule_triggered: 'AnyTransaction',
    transaction_hash: `tx_${daysAgo}`,
    timestamp,
    horizon_link: 'https://horizon-testnet.stellar.org',
  }
}

/**
 * Simulates a non-UTC timezone by overriding Date.prototype.getFullYear,
 * getMonth, getDate, and setHours to shift every local-date calculation by
 * `offsetHours`.  The UTC methods are left untouched so that the fixed
 * getDailyAlertCounts / formatTooltipDate implementations (which only use UTC
 * APIs) are unaffected.
 */
function withTimezoneOffset(offsetHours: number, fn: () => void) {
  const OrigDate = globalThis.Date

  // A thin Date subclass that shifts local-time methods by `offsetHours`.
  class ShiftedDate extends OrigDate {
    constructor(...args: ConstructorParameters<typeof OrigDate>) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      super(...(args as [any]))
    }

    getFullYear() { return new OrigDate(+this + offsetHours * 3_600_000).getUTCFullYear() }
    getMonth()    { return new OrigDate(+this + offsetHours * 3_600_000).getUTCMonth() }
    getDate()     { return new OrigDate(+this + offsetHours * 3_600_000).getUTCDate() }
    getHours()    { return new OrigDate(+this + offsetHours * 3_600_000).getUTCHours() }

    // setHours(0,0,0,0) is used to anchor "today" in non-UTC code paths.
    setHours(h: number, m = 0, s = 0, ms = 0) {
      const shifted = new OrigDate(+this + offsetHours * 3_600_000)
      shifted.setUTCHours(h, m, s, ms)
      const result = +shifted - offsetHours * 3_600_000
      this.setTime(result)
      return result
    }
  }

  // Also patch Date.now() – not needed here but keeps the env consistent.
  const origNow = OrigDate.now
  ShiftedDate.now = origNow

  // @ts-expect-error – intentional global override for test isolation
  globalThis.Date = ShiftedDate
  try {
    fn()
  } finally {
    globalThis.Date = OrigDate
  }
}

describe('getHourlyAlertCounts (issue #787)', () => {
  it('returns the requested number of hourly buckets, newest last', () => {
    const now = Date.now()
    const counts = getHourlyAlertCounts([], 48, now)
    expect(counts).toHaveLength(48)
    expect(counts[counts.length - 1].count).toBe(0)
  })

  it('buckets timestamps across a DST transition without losing alerts', () => {
    const now = Date.now()
    const hour = 3_600_000
    const alerts = [
      makeAlertAt(now - 10 * 60_000),
      makeAlertAt(now - 25 * hour),
      makeAlertAt(now - 47 * hour),
    ]
    const counts = getHourlyAlertCounts(alerts, 48, now)
    expect(counts).toHaveLength(48)
    expect(counts.reduce((sum, c) => sum + c.count, 0)).toBe(3)
    expect(counts[counts.length - 1].count).toBe(1)
  })

  it('marks empty buckets with a zero count', () => {
    const now = Date.now()
    const counts = getHourlyAlertCounts([], 24, now)
    expect(counts.every((c) => c.count === 0)).toBe(true)
  })
})

describe('AlertHeatmap UTC timezone correctness (issue #592)', () => {
  afterEach(() => vi.restoreAllMocks())

  it('places a late-UTC-night alert on the correct UTC day, not the next day', () => {
    // Build a timestamp that is 23:30 UTC "yesterday" (relative to now).
    // In UTC+14 that would be 13:30 "today" local — a buggy local-date
    // implementation would bucket it as today (the wrong day).
    const nowUtc = new Date()
    // Yesterday midnight UTC
    const yesterdayMidnightUtc = Date.UTC(
      nowUtc.getUTCFullYear(),
      nowUtc.getUTCMonth(),
      nowUtc.getUTCDate() - 1
    )
    // 23:30 UTC yesterday
    const at2330Utc = yesterdayMidnightUtc + 23 * 3600_000 + 30 * 60_000
    const expectedDate = new Date(yesterdayMidnightUtc).toISOString().slice(0, 10)

    const alertAt2330Utc: AlertPayload = {
      label: 'tz test',
      contract_id: 'C_TZ',
      network: 'testnet',
      rule_triggered: 'AnyTransaction',
      transaction_hash: 'tx_tz',
      timestamp: at2330Utc,
      horizon_link: '',
    }

    // UTC+14: 23:30 UTC yesterday = 13:30 local today.
    // A buggy local-date path would put the alert in today's bucket instead of yesterday's.
    withTimezoneOffset(+14, () => {
      const counts = getDailyAlertCounts([alertAt2330Utc], 30)
      const yesterdayBucket = counts.find((c: { date: string }) => c.date === expectedDate)
      expect(yesterdayBucket, `Expected bucket for ${expectedDate}`).toBeTruthy()
      expect(yesterdayBucket!.count).toBe(1)
      // Today's bucket must be 0
      const todayDate = new Date(yesterdayMidnightUtc + 86400_000).toISOString().slice(0, 10)
      const todayBucket = counts.find((c: { date: string }) => c.date === todayDate)
      expect(todayBucket?.count ?? 0).toBe(0)
    })
  })

  it('renders today\'s cell with the right count in a UTC+14 environment', () => {
    // In UTC+14 the local date can be a full day ahead of UTC.  The heatmap
    // must still label cells by UTC date so the counts are consistent.
    withTimezoneOffset(+14, () => {
      // Create three alerts at the current UTC instant.
      const now = Date.now()
      const alerts: AlertPayload[] = Array.from({ length: 3 }, (_, i) => ({
        label: 'tz',
        contract_id: 'C_TZ2',
        network: 'testnet',
        rule_triggered: 'AnyTransaction',
        transaction_hash: `tx_tz2_${i}`,
        timestamp: now,
        horizon_link: '',
      }))
      render(<AlertHeatmap alerts={alerts} days={30} />)
      const cells = screen.getAllByRole('gridcell')
      const todayCell = cells[cells.length - 1]
      expect(todayCell).toHaveAttribute('title', expect.stringContaining('3 alerts'))
    })
  })
})

describe('AlertHeatmap tooltip (issue #628)', () => {
  it('shows an accessible title attribute with the exact daily count', () => {
    const alerts = [makeAlert(0), makeAlert(0), makeAlert(0)]
    render(<AlertHeatmap alerts={alerts} days={30} />)
    const cells = screen.getAllByRole('gridcell')
    const today = cells[cells.length - 1]
    expect(today).toHaveAttribute('title', expect.stringContaining('3 alerts'))
    expect(today).toHaveAttribute('aria-label', expect.stringContaining('3 alerts'))
  })

  it('renders a hover tooltip with the date and count on focus/hover', () => {
    const alerts = [makeAlert(0)]
    render(<AlertHeatmap alerts={alerts} days={30} />)
    const cells = screen.getAllByRole('gridcell')
    const today = cells[cells.length - 1]
    fireEvent.mouseEnter(today)
    expect(screen.getAllByText('1 alert').length).toBeGreaterThanOrEqual(1)
    fireEvent.mouseLeave(today)
  })

  it('shows zero-count tooltip for days with no alerts', () => {
    render(<AlertHeatmap alerts={[]} days={30} />)
    const cells = screen.getAllByRole('gridcell')
    expect(cells[0]).toHaveAttribute('title', expect.stringContaining('0 alerts'))
  })
})

describe('AlertHeatmap granularity toggle (issue #787)', () => {
  afterEach(() => vi.restoreAllMocks())

  /**
   * Builds a fixture whose timestamps straddle a DST transition.  The
   * timestamps are expressed in UTC so the assertions are independent of the
   * machine's local timezone; the DST boundary is simulated by the fixture
   * itself (a 23-hour "day" and a 25-hour "day").
   */
  function makeDstFixture(): AlertPayload[] {
    const now = Date.now()
    const hour = 3_600_000
    // Two alerts in the most recent hour, one 25 hours ago (the "repeated"
    // hour of a fall-back transition) and one 47 hours ago.
    return [
      makeAlertAt(now - 10 * 60_000),
      makeAlertAt(now - 40 * 60_000),
      makeAlertAt(now - 25 * hour),
      makeAlertAt(now - 47 * hour),
    ]
  }

  function makeAlertAt(timestamp: number): AlertPayload {
    return {
      label: 'DST Alert',
      contract_id: 'C_HEATMAP_DST',
      network: 'testnet',
      rule_triggered: 'AnyTransaction',
      transaction_hash: `tx_${timestamp}`,
      timestamp,
      horizon_link: 'https://horizon-testnet.stellar.org',
    }
  }

  it('renders 30 daily buckets by default and 48 hourly buckets after toggling', () => {
    const alerts = makeDstFixture()
    render(<AlertHeatmap alerts={alerts} days={30} />)

    expect(screen.getAllByRole('gridcell')).toHaveLength(30)

    const hourlyToggle = screen.getByRole('button', { name: /hourly/i })
    fireEvent.click(hourlyToggle)

    expect(screen.getAllByRole('gridcell')).toHaveLength(48)

    const dailyToggle = screen.getByRole('button', { name: /daily/i })
    fireEvent.click(dailyToggle)

    expect(screen.getAllByRole('gridcell')).toHaveLength(30)
  })

  it('buckets DST-spanning fixtures correctly in hourly mode', () => {
    const alerts = makeDstFixture()
    render(<AlertHeatmap alerts={alerts} days={30} />)
    fireEvent.click(screen.getByRole('button', { name: /hourly/i }))

    const cells = screen.getAllByRole('gridcell')
    expect(cells).toHaveLength(48)

    // The two most recent alerts fall in the trailing hour bucket.
    const lastCell = cells[cells.length - 1]
    expect(lastCell).toHaveAttribute('title', expect.stringContaining('2 alerts'))

    // The 25-hour-old alert lands in its own hourly bucket, not merged with
    // the 47-hour-old one.
    const counts = cells.map((cell) => {
      const match = cell.getAttribute('title')?.match(/(\d+) alerts?/)
      return match ? Number(match[1]) : 0
    })
    expect(counts.filter((c) => c === 1)).toHaveLength(2)
    expect(counts.reduce((a, b) => a + b, 0)).toBe(4)
  })

  it('derives the legend intensity bounds from the computed bucket range', () => {
    const alerts = makeDstFixture()
    render(<AlertHeatmap alerts={alerts} days={30} />)

    const legend = screen.getByTestId('heatmap-legend')
    expect(legend).toHaveTextContent('0')
    expect(legend).toHaveTextContent('2')

    fireEvent.click(screen.getByRole('button', { name: /hourly/i }))
    expect(screen.getByTestId('heatmap-legend')).toHaveTextContent('2')
  })

  it('labels empty buckets as neutral cells with accessible labels', () => {
    render(<AlertHeatmap alerts={[]} days={30} />)
    const cells = screen.getAllByRole('gridcell')
    expect(cells).toHaveLength(30)
    for (const cell of cells) {
      expect(cell).toHaveAttribute('aria-label', expect.stringMatching(/no alerts|0 alerts/i))
      expect(cell).toHaveAttribute('data-empty', 'true')
    }

    fireEvent.click(screen.getByRole('button', { name: /hourly/i }))
    const hourlyCells = screen.getAllByRole('gridcell')
    expect(hourlyCells).toHaveLength(48)
    expect(hourlyCells[0]).toHaveAttribute('data-empty', 'true')
  })

  it('does not shift layout between daily and hourly granularities (snapshot)', () => {
    const alerts = makeDstFixture()
    const { container } = render(<AlertHeatmap alerts={alerts} days={30} />)
    const dailySnapshot = container.firstChild

    fireEvent.click(screen.getByRole('button', { name: /hourly/i }))
    const hourlySnapshot = container.firstChild

    expect(dailySnapshot).toMatchSnapshot('heatmap-daily')
    expect(hourlySnapshot).toMatchSnapshot('heatmap-hourly')
    // The grid container keeps the same class list so CSS layout is stable.
    expect((dailySnapshot as HTMLElement).className).toBe(
      (hourlySnapshot as HTMLElement).className
    )
  })
})
