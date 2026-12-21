// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { exportRuleTemplates, importRuleTemplates, getRuleTemplates } from '@/lib/ruleTemplates'
import { STORAGE_KEYS } from '@/lib/storageKeys'

describe('rule template import/export', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('round-trips templates preserving rules exactly and dedupes names on import', () => {
    const original = [
      {
        id: 'tpl-1',
        name: 'Treasury watch',
        created_at: 1000,
        rules: [{ type: 'LargeTransfer', threshold_xlm: 1000, name: 'big' }],
      },
    ] as any

    const json = exportRuleTemplates(original)
    const first = importRuleTemplates(JSON.parse(json))
    expect(first.errors).toEqual([])
    expect(first.imported).toHaveLength(1)
    expect(first.imported[0].name).toBe('Treasury watch')
    expect(first.imported[0].rules).toEqual(original[0].rules)

    // importing again should dedupe by name suffixing
    const second = importRuleTemplates(JSON.parse(json))
    expect(second.errors).toEqual([])
    expect(second.imported[0].name).toBe('Treasury watch (2)')
    expect(second.imported[0].rules).toEqual(original[0].rules)

    const stored = getRuleTemplates()
    expect(stored).toHaveLength(2)
    expect(stored[0].rules).toEqual(original[0].rules)
    expect(stored[1].rules).toEqual(original[0].rules)
  })

  it('rejects invalid import payloads with field-level errors', () => {
    const result = importRuleTemplates([{ rules: [] }])
    expect(result.imported).toHaveLength(0)
    expect(result.errors.length).toBeGreaterThan(0)
    expect(result.errors[0]).toMatch(/name/)
  })

  it('rejects non-array payloads', () => {
    const result = importRuleTemplates({ nope: true } as any)
    expect(result.imported).toHaveLength(0)
    expect(result.errors[0]).toMatch(/Invalid import payload/)
  })
})
