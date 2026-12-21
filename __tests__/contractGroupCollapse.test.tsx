import { describe, it, expect, beforeEach } from 'vitest'
import { STORAGE_KEYS } from '@/lib/storageKeys'

describe('contract group collapse persistence (#778)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('uses a dedicated storage key for collapsed groups', () => {
    expect(STORAGE_KEYS.CONTRACT_GROUPS_COLLAPSED).toBe('txwatch_contract_groups_collapsed')
  })

  it('persists and restores collapsed group keys', () => {
    const collapsed = ['network:mainnet', 'Custom Group']
    localStorage.setItem(STORAGE_KEYS.CONTRACT_GROUPS_COLLAPSED, JSON.stringify(collapsed))
    const raw = localStorage.getItem(STORAGE_KEYS.CONTRACT_GROUPS_COLLAPSED)
    expect(raw).not.toBeNull()
    const parsed = JSON.parse(raw as string)
    expect(parsed).toEqual(collapsed)

    // restore shape used by page
    const next: Record<string, boolean> = {}
    for (const k of parsed) if (typeof k === 'string') next[k] = true
    expect(next['network:mainnet']).toBe(true)
    expect(next['Custom Group']).toBe(true)
    expect(next['network:testnet']).toBeUndefined()
  })
})
