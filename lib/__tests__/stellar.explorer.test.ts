import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  explorerTxUrl,
  explorerContractUrl,
  explorerAccountUrl,
  resolveExplorerLink,
  STELLAR_EXPERT_BASE,
  STELLARCHAIN_BASE,
  HORIZON_URLS,
} from '../stellar'

describe('explorerTxUrl', () => {
  it('uses "public" segment for mainnet', () => {
    const url = explorerTxUrl('mainnet', 'abc123')
    expect(url).toBe(`${STELLAR_EXPERT_BASE}/public/tx/abc123`)
  })

  it('uses "testnet" segment for testnet', () => {
    const url = explorerTxUrl('testnet', 'abc123')
    expect(url).toBe(`${STELLAR_EXPERT_BASE}/testnet/tx/abc123`)
  })

  it('uses "futurenet" segment for futurenet', () => {
    const url = explorerTxUrl('futurenet', 'abc123')
    expect(url).toBe(`${STELLAR_EXPERT_BASE}/futurenet/tx/abc123`)
  })

  it('includes the full tx hash in the URL', () => {
    const hash = 'a'.repeat(64)
    const url = explorerTxUrl('mainnet', hash)
    expect(url).toContain(hash)
  })

  it('defaults to Stellar Expert when no explorer id is given', () => {
    expect(explorerTxUrl('mainnet', 'abc123')).toBe(
      explorerTxUrl('mainnet', 'abc123', 'stellar-expert'),
    )
  })

  it('builds StellarChain URLs', () => {
    expect(explorerTxUrl('mainnet', 'abc123', 'stellarchain')).toBe(
      `${STELLARCHAIN_BASE}/public/tx/abc123`,
    )
    expect(explorerTxUrl('testnet', 'abc123', 'stellarchain')).toBe(
      `${STELLARCHAIN_BASE}/testnet/tx/abc123`,
    )
    expect(explorerTxUrl('futurenet', 'abc123', 'stellarchain')).toBe(
      `${STELLARCHAIN_BASE}/futurenet/tx/abc123`,
    )
  })

  it('builds Horizon JSON URLs', () => {
    expect(explorerTxUrl('mainnet', 'abc123', 'horizon')).toBe(
      `${HORIZON_URLS.mainnet}/transactions/abc123`,
    )
    expect(explorerTxUrl('testnet', 'abc123', 'horizon')).toBe(
      `${HORIZON_URLS.testnet}/transactions/abc123`,
    )
    expect(explorerTxUrl('futurenet', 'abc123', 'horizon')).toBe(
      `${HORIZON_URLS.futurenet}/transactions/abc123`,
    )
  })
})

describe('explorerContractUrl', () => {
  it('uses "public" segment for mainnet', () => {
    const url = explorerContractUrl('mainnet', 'CABC')
    expect(url).toBe(`${STELLAR_EXPERT_BASE}/public/contract/CABC`)
  })

  it('uses "testnet" segment for testnet', () => {
    const url = explorerContractUrl('testnet', 'CABC')
    expect(url).toBe(`${STELLAR_EXPERT_BASE}/testnet/contract/CABC`)
  })

  it('uses "futurenet" segment for futurenet', () => {
    const url = explorerContractUrl('futurenet', 'CABC')
    expect(url).toBe(`${STELLAR_EXPERT_BASE}/futurenet/contract/CABC`)
  })

  it('includes the contract ID in the URL', () => {
    const id = 'C' + 'A'.repeat(55)
    const url = explorerContractUrl('mainnet', id)
    expect(url).toContain(id)
  })

  it('defaults to Stellar Expert when no explorer id is given', () => {
    expect(explorerContractUrl('mainnet', 'CABC')).toBe(
      explorerContractUrl('mainnet', 'CABC', 'stellar-expert'),
    )
  })

  it('builds StellarChain URLs', () => {
    expect(explorerContractUrl('mainnet', 'CABC', 'stellarchain')).toBe(
      `${STELLARCHAIN_BASE}/public/contract/CABC`,
    )
    expect(explorerContractUrl('testnet', 'CABC', 'stellarchain')).toBe(
      `${STELLARCHAIN_BASE}/testnet/contract/CABC`,
    )
    expect(explorerContractUrl('futurenet', 'CABC', 'stellarchain')).toBe(
      `${STELLARCHAIN_BASE}/futurenet/contract/CABC`,
    )
  })

  it('builds Horizon JSON URLs', () => {
    expect(explorerContractUrl('mainnet', 'CABC', 'horizon')).toBe(
      `${HORIZON_URLS.mainnet}/contracts/CABC`,
    )
    expect(explorerContractUrl('testnet', 'CABC', 'horizon')).toBe(
      `${HORIZON_URLS.testnet}/contracts/CABC`,
    )
    expect(explorerContractUrl('futurenet', 'CABC', 'horizon')).toBe(
      `${HORIZON_URLS.futurenet}/contracts/CABC`,
    )
  })
})

describe('explorerAccountUrl', () => {
  const account = 'G' + 'A'.repeat(55)

  it('builds Stellar Expert URLs for every network', () => {
    expect(explorerAccountUrl('mainnet', account, 'stellar-expert')).toBe(
      `${STELLAR_EXPERT_BASE}/public/account/${account}`,
    )
    expect(explorerAccountUrl('testnet', account, 'stellar-expert')).toBe(
      `${STELLAR_EXPERT_BASE}/testnet/account/${account}`,
    )
    expect(explorerAccountUrl('futurenet', account, 'stellar-expert')).toBe(
      `${STELLAR_EXPERT_BASE}/futurenet/account/${account}`,
    )
  })

  it('defaults to Stellar Expert when no explorer id is given', () => {
    expect(explorerAccountUrl('mainnet', account)).toBe(
      explorerAccountUrl('mainnet', account, 'stellar-expert'),
    )
  })

  it('builds StellarChain URLs for every network', () => {
    expect(explorerAccountUrl('mainnet', account, 'stellarchain')).toBe(
      `${STELLARCHAIN_BASE}/public/account/${account}`,
    )
    expect(explorerAccountUrl('testnet', account, 'stellarchain')).toBe(
      `${STELLARCHAIN_BASE}/testnet/account/${account}`,
    )
    expect(explorerAccountUrl('futurenet', account, 'stellarchain')).toBe(
      `${STELLARCHAIN_BASE}/futurenet/account/${account}`,
    )
  })

  it('builds Horizon JSON URLs for every network', () => {
    expect(explorerAccountUrl('mainnet', account, 'horizon')).toBe(
      `${HORIZON_URLS.mainnet}/accounts/${account}`,
    )
    expect(explorerAccountUrl('testnet', account, 'horizon')).toBe(
      `${HORIZON_URLS.testnet}/accounts/${account}`,
    )
    expect(explorerAccountUrl('futurenet', account, 'horizon')).toBe(
      `${HORIZON_URLS.futurenet}/accounts/${account}`,
    )
  })
})

describe('resolveExplorerLink fallback behaviour', () => {
  const hash = 'b'.repeat(64)
  const contractId = 'C' + 'B'.repeat(55)
  const account = 'G' + 'B'.repeat(55)

  it('prefers the preference-derived URL when the explorer supports the kind', () => {
    const coreLink = `${STELLAR_EXPERT_BASE}/public/tx/${hash}`
    expect(
      resolveExplorerLink({
        kind: 'tx',
        network: 'mainnet',
        id: hash,
        explorer: 'stellarchain',
        fallback: coreLink,
      }),
    ).toBe(`${STELLARCHAIN_BASE}/public/tx/${hash}`)
  })

  it('falls back to the core-provided link when the chosen explorer lacks support', () => {
    const coreLink = `${STELLAR_EXPERT_BASE}/public/contract/${contractId}`
    expect(
      resolveExplorerLink({
        kind: 'contract',
        network: 'mainnet',
        id: contractId,
        explorer: 'horizon',
        fallback: coreLink,
      }),
    ).toBe(coreLink)
  })

  it('falls back to the core-provided link for unsupported account lookups', () => {
    const coreLink = `${STELLAR_EXPERT_BASE}/public/account/${account}`
    expect(
      resolveExplorerLink({
        kind: 'account',
        network: 'mainnet',
        id: account,
        explorer: 'horizon',
        fallback: coreLink,
      }),
    ).toBe(coreLink)
  })

  it('returns the preference-derived URL when no fallback is provided', () => {
    expect(
      resolveExplorerLink({
        kind: 'tx',
        network: 'testnet',
        id: hash,
        explorer: 'horizon',
      }),
    ).toBe(`${HORIZON_URLS.testnet}/transactions/${hash}`)
  })

  it('returns undefined when neither a derived URL nor a fallback exists', () => {
    expect(
      resolveExplorerLink({
        kind: 'contract',
        network: 'testnet',
        id: contractId,
        explorer: 'horizon',
      }),
    ).toBeUndefined()
  })
})

describe('preference changes re-render links without reload', () => {
  const hash = 'c'.repeat(64)

  beforeEach(() => {
    vi.resetModules()
  })

  it('updates the rendered link when the stored explorer preference changes', async () => {
    const store = new Map<string, string>()
    const listeners = new Set<() => void>()

    const readPreference = () => store.get('explorer') ?? 'stellar-expert'
    const setPreference = (value: string) => {
      store.set('explorer', value)
      listeners.forEach((listener) => listener())
    }
    const subscribe = (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }

    const renderLink = () =>
      resolveExplorerLink({
        kind: 'tx',
        network: 'mainnet',
        id: hash,
        explorer: readPreference(),
      })

    const renders: Array<string | undefined> = []
    const rerender = () => renders.push(renderLink())
    subscribe(rerender)

    rerender()
    setPreference('stellarchain')
    setPreference('horizon')

    expect(renders).toEqual([
      `${STELLAR_EXPERT_BASE}/public/tx/${hash}`,
      `${STELLARCHAIN_BASE}/public/tx/${hash}`,
      `${HORIZON_URLS.mainnet}/transactions/${hash}`,
    ])
  })
})
