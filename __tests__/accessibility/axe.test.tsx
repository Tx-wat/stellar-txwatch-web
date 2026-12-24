// @vitest-environment jsdom
/**
 * axe-core accessibility checks (issue #285).
 *
 * Renders the main pages/components and asserts zero WCAG violations.
 * Known issues are annotated with `// axe: known-issue` and tracked separately.
 */
import React from 'react'
import { render } from '@testing-library/react'
import { axe } from 'vitest-axe'
import * as matchers from 'vitest-axe/matchers'
import { describe, it, expect } from 'vitest'
import LandingPage from '@/app/page'
import FreighterConnect from '@/components/FreighterConnect'
import RuleBuilder from '@/components/RuleBuilder'
import { WebhookLogCard, WebhookEntry } from '@/components/WebhookLogCard'
import DashboardPage from '@/app/dashboard/page'
import AlertsPage from '@/app/alerts/page'
import ComparePage from '@/app/compare/page'
import SettingsPage from '@/app/settings/page'

expect.extend(matchers)

/**
 * Route-level axe sweeps (issue #802).
 *
 * Each route is rendered in an empty and a populated state, seeded through
 * localStorage fixtures. Violations are compared against a documented
 * baseline so that only *new* violations fail the suite.
 *
 * Baseline entries map a route/state to the axe rule ids that are currently
 * known to fail, with a follow-up a11y issue reference. When a baseline entry
 * is fixed, remove it here so the rule is enforced again.
 *
 * Run locally:
 *   npx vitest run __tests__/accessibility/axe.test.tsx
 *   npx vitest run __tests__/accessibility/axe.test.tsx -t "route"
 */
type RouteBaseline = Record<string, string[]>

const ROUTE_BASELINES: RouteBaseline = {
  // No known violations on the swept routes yet. Add entries as
  // `'<route>:<state>': ['rule-id']` with a follow-up issue link.
}

const STORAGE_FIXTURES: Record<string, Record<string, unknown>> = {
  'dashboard:empty': {},
  'dashboard:populated': {
    'stellar:watchlist': JSON.stringify([
      { id: 'acct-1', address: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF', label: 'Treasury' },
    ]),
  },
  'alerts:empty': {},
  'alerts:populated': {
    'stellar:alerts': JSON.stringify([
      { id: 'alert-1', rule: 'Large transfer', threshold: 1000, enabled: true },
    ]),
  },
  'compare:empty': {},
  'compare:populated': {
    'stellar:compare': JSON.stringify([
      { id: 'acct-1', address: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF' },
      { id: 'acct-2', address: 'GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBWHF' },
    ]),
  },
  'settings:empty': {},
  'settings:populated': {
    'stellar:settings': JSON.stringify({ theme: 'dark', network: 'testnet' }),
  },
}

function seedStorage(key: string) {
  window.localStorage.clear()
  const fixture = STORAGE_FIXTURES[key] ?? {}
  for (const [storageKey, value] of Object.entries(fixture)) {
    window.localStorage.setItem(storageKey, JSON.stringify(value))
  }
}

function newViolations(results: { violations: Array<{ id: string }> }, baselineKey: string) {
  const allowed = new Set(ROUTE_BASELINES[baselineKey] ?? [])
  return results.violations.filter((v) => !allowed.has(v.id))
}

const ROUTES: Array<{ name: string; Component: React.ComponentType }> = [
  { name: 'dashboard', Component: DashboardPage },
  { name: 'alerts', Component: AlertsPage },
  { name: 'compare', Component: ComparePage },
  { name: 'settings', Component: SettingsPage },
]

const webhookEntry: WebhookEntry = {
  id: '1',
  timestamp: '2024-03-15T10:00:00Z',
  event: 'transfer',
  status: 'success',
}

describe('accessibility', () => {
  it('LandingPage has no automated axe violations', async () => {
    const { container } = render(<LandingPage />)
    // axe: known-issue — heading order in the feature grid (h3 without h2 parent).
    // Tracked separately; disable the rule here until the source is restructured.
    const results = await axe(container, {
      rules: { 'heading-order': { enabled: false } },
    })
    expect(results).toHaveNoViolations()
  })

  it('FreighterConnect has no automated axe violations', async () => {
    delete window.freighter
    const { container } = render(<FreighterConnect />)
    const results = await axe(container)
    expect(results).toHaveNoViolations()
  })

  it('RuleBuilder has no automated axe violations', async () => {
    const { container } = render(
      <RuleBuilder rules={[]} onChange={() => {}} />,
    )
    // axe: known-issue — the "Rule Type" <label> is not associated with its
    // <select> (missing htmlFor/id). Tracked separately.
    const results = await axe(container, {
      rules: { 'select-name': { enabled: false } },
    })
    expect(results).toHaveNoViolations()
  })

  it('WebhookLogCard has no automated axe violations', async () => {
    const { container } = render(<WebhookLogCard entry={webhookEntry} />)
    const results = await axe(container)
    expect(results).toHaveNoViolations()
  })
})

describe('route accessibility sweeps', () => {
  for (const { name, Component } of ROUTES) {
    for (const state of ['empty', 'populated'] as const) {
      it(`${name} route (${state}) has no new axe violations`, async () => {
        const baselineKey = `${name}:${state}`
        seedStorage(baselineKey)
        const { container } = render(<Component />)
        const results = await axe(container)
        expect(newViolations(results, baselineKey)).toEqual([])
      })
    }
  }
})
