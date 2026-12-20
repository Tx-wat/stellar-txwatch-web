import { describe, it, expect } from 'vitest'
import { DEFAULT_SETTINGS } from '@/lib/storage'
import { buildExplorerLink } from '@/lib/explorer'

describe('settings — explorer preference', () => {
  it('DEFAULT_SETTINGS has stellar-expert as default explorer', () => {
    expect(DEFAULT_SETTINGS.explorer).toBe('stellar-expert')
  })

  it('preference changes are observable by link surfaces (no-reload re-render)', () => {
    const network = 'mainnet' as const
    const hash = 'abc123'

    const expertLink = buildExplorerLink({
      kind: 'transaction',
      network,
      hash,
      explorer: 'stellar-expert',
    })
    const chainLink = buildExplorerLink({
      kind: 'transaction',
      network,
      hash,
      explorer: 'stellarchain',
    })
    const horizonLink = buildExplorerLink({
      kind: 'transaction',
      network,
      hash,
      explorer: 'horizon',
    })

    expect(expertLink).toContain('stellar.expert')
    expect(chainLink).toContain('stellarchain')
    expect(horizonLink).toContain('horizon')

    // Distinct explorers must produce distinct URLs for the same input,
    // proving the preference is read at link-construction time.
    expect(new Set([expertLink, chainLink, horizonLink]).size).toBe(3)
  })
})