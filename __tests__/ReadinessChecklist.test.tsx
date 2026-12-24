import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import ReadinessChecklist from '@/components/ReadinessChecklist'

vi.mock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SENTRY_DSN: '' } }))
vi.mock('@/lib/storage', () => ({ getApiKey: () => null }))
vi.mock('@/lib/api', () => ({
  isApiConfigured: () => false,
  probeAppHeaders: vi.fn(async () => ({
    ok: true,
    status: 200,
    headers: {
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'content-security-policy': "default-src 'self'",
    },
  })),
}))

describe('ReadinessChecklist', () => {
  it('renders every dimension with a summary and remediation links', async () => {
    render(<ReadinessChecklist />)

    expect(await screen.findByText('5 passing · 2 warnings · 0 failing')).toBeInTheDocument()
    expect(screen.getByText('Error tracking (Sentry)')).toBeInTheDocument()
    expect(screen.getByText('Bundle size budgets')).toBeInTheDocument()
    expect(screen.getAllByRole('link')).toHaveLength(7)
  })
})
