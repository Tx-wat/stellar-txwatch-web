import { describe, it, expect, beforeEach, vi } from 'vitest'
import { truncateIdentifier, trackUserAction, addSentryBreadcrumb } from '../sentryBreadcrumbs'

const addBreadcrumbMock = vi.fn()

vi.mock('@sentry/nextjs', () => ({
  addBreadcrumb: (...args: unknown[]) => addBreadcrumbMock(...args),
}))

describe('sentry breadcrumbs', () => {
  beforeEach(() => {
    addBreadcrumbMock.mockClear()
    delete process.env.NEXT_PUBLIC_SENTRY_DSN
  })

  it('truncates long identifiers consistently', () => {
    const id = 'GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWX'
    expect(truncateIdentifier(id)).toBe(`${id.slice(0, 8)}...${id.slice(-8)}`)
    expect(truncateIdentifier('short-id')).toBe('short-id')
  })

  it('records typed user action breadcrumbs when Sentry is enabled', () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = 'https://example.ingest.sentry.io/1'
    const id = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
    trackUserAction('contract.delete', { contract_id: id, count: 1 })

    expect(addBreadcrumbMock).toHaveBeenCalledTimes(1)
    const [breadcrumb] = addBreadcrumbMock.mock.calls[0] as [Record<string, unknown>]
    expect(breadcrumb.category).toBe('user.action')
    expect(breadcrumb.message).toBe('action:contract.delete')
    expect((breadcrumb.data as Record<string, unknown>).action).toBe('contract.delete')
    expect((breadcrumb.data as Record<string, unknown>).contract_id).toBe(
      `${id.slice(0, 8)}...${id.slice(-8)}`,
    )
  })

  it('does not record breadcrumbs when Sentry is disabled', () => {
    trackUserAction('contract.save', { contract_id: 'GABCDEF1234567890' })
    addSentryBreadcrumb({ category: 'x', message: 'y' })
    expect(addBreadcrumbMock).not.toHaveBeenCalled()
  })
})
