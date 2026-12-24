// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import NetworkPie from '@/components/NetworkPie'
import type { Network } from '@/types'

type Datum = { network: Network; count: number }

const COLORS: Record<Network, string> = {
  mainnet: '#34d399',
  testnet: '#fbbf24',
  futurenet: '#a78bfa',
}

/** All numbers in an SVG path `d`, in order. */
function numbers(d: string): number[] {
  return (d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi) ?? []).map(Number)
}

function slices(container: HTMLElement) {
  return Array.from(container.querySelectorAll('svg > path, svg > circle'))
}

describe('NetworkPie — series derivation', () => {
  it('renders nothing when there is no data', () => {
    const { container } = render(<NetworkPie data={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when every count is zero', () => {
    const { container } = render(
      <NetworkPie
        data={[
          { network: 'mainnet', count: 0 },
          { network: 'testnet', count: 0 },
        ]}
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('draws a full circle in the network colour when one network has everything', () => {
    const { container } = render(<NetworkPie data={[{ network: 'testnet', count: 7 }]} />)
    const drawn = slices(container)
    expect(drawn).toHaveLength(1)
    expect(drawn[0].tagName.toLowerCase()).toBe('circle')
    expect(drawn[0]).toHaveAttribute('fill', COLORS.testnet)
    expect(drawn[0]).toHaveAttribute('r', '40')
  })

  it('draws one wedge per network, in the order given, each in its own colour', () => {
    const data: Datum[] = [
      { network: 'futurenet', count: 1 },
      { network: 'mainnet', count: 1 },
      { network: 'testnet', count: 2 },
    ]
    const { container } = render(<NetworkPie data={data} />)
    const drawn = slices(container)
    expect(drawn.map((el) => el.tagName.toLowerCase())).toEqual(['path', 'path', 'path'])
    expect(drawn.map((el) => el.getAttribute('fill'))).toEqual([COLORS.futurenet, COLORS.mainnet, COLORS.testnet])
  })

  it('starts the first wedge at 12 o’clock', () => {
    const { container } = render(
      <NetworkPie
        data={[
          { network: 'mainnet', count: 1 },
          { network: 'testnet', count: 1 },
        ]}
      />,
    )
    // d = M 50 50 L x1 y1 A 40 40 0 large sweep x2 y2 Z, so numbers() is
    // [50, 50, x1, y1, 40, 40, 0, large, sweep, x2, y2].
    const [, , x1, y1] = numbers(slices(container)[0].getAttribute('d')!)
    expect(x1).toBeCloseTo(50, 5)
    expect(y1).toBeCloseTo(10, 5)
  })

  it('sweeps clockwise and sizes each wedge by its share', () => {
    // 3 of 4 = 270 degrees, from 12 o'clock to 9 o'clock; the last 90 degrees close the circle.
    const { container } = render(
      <NetworkPie
        data={[
          { network: 'mainnet', count: 3 },
          { network: 'testnet', count: 1 },
        ]}
      />,
    )
    const [big, small] = slices(container).map((el) => numbers(el.getAttribute('d')!))

    // Big wedge: M 50 50 L 50 10 A 40 40 0 1 1 x2 y2 Z, ending at 9 o'clock (10, 50).
    expect(big.slice(4, 8)).toEqual([40, 40, 0, 1]) // radii, rotation, large-arc flag
    expect(big[8]).toBe(1) // sweep flag: clockwise
    expect(big[9]).toBeCloseTo(10, 5)
    expect(big[10]).toBeCloseTo(50, 5)

    // Small wedge starts where the big one ended, does not need the large arc, and ends at 12 o'clock.
    expect(small[2]).toBeCloseTo(10, 5)
    expect(small[3]).toBeCloseTo(50, 5)
    expect(small[7]).toBe(0) // large-arc flag off
    expect(small[9]).toBeCloseTo(50, 5)
    expect(small[10]).toBeCloseTo(10, 5)
  })

  it('uses the large-arc flag only for a wedge over half the circle', () => {
    const half = render(
      <NetworkPie
        data={[
          { network: 'mainnet', count: 1 },
          { network: 'testnet', count: 1 },
        ]}
      />,
    )
    for (const el of slices(half.container)) expect(numbers(el.getAttribute('d')!)[7]).toBe(0)
    half.unmount()

    const over = render(
      <NetworkPie
        data={[
          { network: 'mainnet', count: 51 },
          { network: 'testnet', count: 49 },
        ]}
      />,
    )
    const flags = slices(over.container).map((el) => numbers(el.getAttribute('d')!)[7])
    expect(flags).toEqual([1, 0])
  })

  it('ignores the order of counts when working out shares', () => {
    const a = render(
      <NetworkPie
        data={[
          { network: 'mainnet', count: 30 },
          { network: 'testnet', count: 10 },
        ]}
      />,
    )
    const b = render(
      <NetworkPie
        data={[
          { network: 'mainnet', count: 3 },
          { network: 'testnet', count: 1 },
        ]}
      />,
    )
    expect(slices(a.container).map((el) => el.getAttribute('d'))).toEqual(
      slices(b.container).map((el) => el.getAttribute('d')),
    )
  })
})

describe('NetworkPie — accessible labelling', () => {
  const data: Datum[] = [
    { network: 'mainnet', count: 3 },
    { network: 'testnet', count: 1 },
    { network: 'futurenet', count: 0 },
  ]

  it('names the chart for assistive technology', () => {
    render(<NetworkPie data={data} />)
    expect(screen.getByRole('img', { name: 'Contracts by network' })).toBeInTheDocument()
  })

  it('also gives the values as a table with a caption and column headers', () => {
    render(<NetworkPie data={data} />)
    const table = screen.getByRole('table', { name: 'Contracts by network' })
    expect(within(table).getByRole('columnheader', { name: 'Network' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'Contracts' })).toBeInTheDocument()
  })

  it('lists a name and a value for every network, in the order given, including a zero', () => {
    render(<NetworkPie data={data} />)
    const table = screen.getByRole('table')
    const rows = within(table).getAllByRole('row').slice(1) // skip the header row
    expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
      ['mainnet', '3'],
      ['testnet', '1'],
      ['futurenet', '0'],
    ])
  })

  it('keeps the table to screen readers only', () => {
    render(<NetworkPie data={data} />)
    expect(screen.getByRole('table')).toHaveClass('sr-only')
  })

  it('groups the chart and its table in one figure', () => {
    const { container } = render(<NetworkPie data={data} />)
    const figure = container.querySelector('figure')
    expect(figure).not.toBeNull()
    expect(within(figure as HTMLElement).getByRole('img')).toBeInTheDocument()
    expect(within(figure as HTMLElement).getByRole('table')).toBeInTheDocument()
  })

  it('has one chart and one table however many networks there are', () => {
    render(<NetworkPie data={[{ network: 'mainnet', count: 5 }]} />)
    expect(screen.getAllByRole('img')).toHaveLength(1)
    expect(screen.getAllByRole('table')).toHaveLength(1)
  })
})
