// @vitest-environment jsdom
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LocaleProvider, renderRich, useTranslation } from '@/lib/i18n/LocaleProvider'

function Probe() {
  const { t, tn, locale, setLocale, formatNumber } = useTranslation()
  return (
    <div>
      <p data-testid="title">{t('settings.title')}</p>
      <p data-testid="locale">{locale}</p>
      <p data-testid="plural">{tn('contracts.footer.contracts', 3)}</p>
      <p data-testid="number">{formatNumber(1234)}</p>
      <button type="button" onClick={() => setLocale('de')}>
        switch
      </button>
    </div>
  )
}

function RichProbe() {
  const { tRich } = useTranslation()
  return <p data-testid="rich">{tRich('settings.apiKey.description', { storageKey: <code>my_key</code> })}</p>
}

describe('LocaleProvider (stub)', () => {
  it('renders English without a provider', () => {
    render(<Probe />)

    expect(screen.getByTestId('title')).toHaveTextContent('Settings')
    expect(screen.getByTestId('locale')).toHaveTextContent('en')
  })

  it('renders the same English output inside the provider', () => {
    render(
      <LocaleProvider locale="en">
        <Probe />
      </LocaleProvider>,
    )

    expect(screen.getByTestId('title')).toHaveTextContent('Settings')
    expect(screen.getByTestId('locale')).toHaveTextContent('en')
    expect(screen.getByTestId('plural')).toHaveTextContent('3 contracts')
    expect(screen.getByTestId('number')).toHaveTextContent('1,234')
  })

  it('resolves regional and unsupported locales to English', () => {
    const { rerender } = render(
      <LocaleProvider locale="en-GB">
        <Probe />
      </LocaleProvider>,
    )
    expect(screen.getByTestId('locale')).toHaveTextContent('en')

    rerender(
      <LocaleProvider locale="fr">
        <Probe />
      </LocaleProvider>,
    )
    expect(screen.getByTestId('locale')).toHaveTextContent('en')
    expect(screen.getByTestId('title')).toHaveTextContent('Settings')
  })

  it('switching locale keeps the source language (no behavioural change)', () => {
    render(
      <LocaleProvider>
        <Probe />
      </LocaleProvider>,
    )

    fireEvent.click(screen.getByText('switch'))

    expect(screen.getByTestId('locale')).toHaveTextContent('en')
    expect(screen.getByTestId('title')).toHaveTextContent('Settings')
  })

  it('renders messages with React nodes in their placeholders', () => {
    render(<RichProbe />)

    const rich = screen.getByTestId('rich')
    expect(rich.querySelector('code')).toHaveTextContent('my_key')
    expect(rich).toHaveTextContent(
      'Stored locally in your browser under my_key. Sent as a Bearer token on every request to the txwatch-core API.',
    )
  })
})

describe('renderRich', () => {
  it('keeps unknown placeholders as text and drops empty segments', () => {
    const nodes = renderRich('{a}{b}', { a: 'x' })

    expect(nodes).toHaveLength(2)
    expect(nodes[1]).toBe('{b}')
  })
})
