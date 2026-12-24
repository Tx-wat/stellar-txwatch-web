// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import TemplateLibrary from '@/components/TemplateLibrary'

const templates = [
  { id: 'tpl-1', name: 'Treasury watch', rules: [{ type: 'LargeTransfer', threshold_xlm: 1000 }], created_at: Date.UTC(2026, 0, 1) },
]

vi.mock('@/hooks/useContracts', () => ({
  useContracts: () => ({ contracts: [{ id: 'c1', label: 'My Contract', contract_id: 'CABC', rules: [] }] }),
}))

vi.mock('@/lib/storage', () => ({
  saveContract: vi.fn(),
}))

vi.mock('@/lib/ruleTemplates', () => ({
  getRuleTemplates: () => templates,
  onRuleTemplatesChange: () => () => {},
  deleteRuleTemplate: vi.fn(),
  duplicateRuleTemplate: vi.fn(() => ({ ...templates[0], id: 'tpl-2', name: 'Treasury watch copy' })),
  exportRuleTemplates: (t: any[]) => JSON.stringify(t),
  importRuleTemplates: (payload: any) => {
    if (!Array.isArray(payload)) return { imported: [], errors: ['Invalid import payload: expected a JSON array of templates.'] }
    if (payload[0] && !payload[0].name) return { imported: [], errors: ['item 1: name - Required'] }
    return { imported: [{ ...payload[0], id: 'tpl-new' }], errors: [] }
  },
}))

describe('TemplateLibrary', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('lists templates with metadata and actions', () => {
    render(<TemplateLibrary />)
    expect(screen.getByText('Rule templates')).toBeInTheDocument()
    expect(screen.getByText('Treasury watch')).toBeInTheDocument()
    expect(screen.getByText(/1 rule/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Apply to contract' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Export all' })).toBeInTheDocument()
  })

  it('surfaces import validation failures with field-level errors', async () => {
    render(<TemplateLibrary />)
    const input = screen.getByLabelText('Import templates JSON') as HTMLInputElement
    const file = new File([JSON.stringify([{ rules: [] }])], 'templates.json', { type: 'application/json' })
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => {
      expect(screen.getByText('Import errors')).toBeInTheDocument()
      expect(screen.getByText(/name - Required/)).toBeInTheDocument()
    })
  })
})
