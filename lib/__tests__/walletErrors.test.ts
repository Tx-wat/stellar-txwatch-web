import { describe, expect, it } from 'vitest'
import { Networks } from '@stellar/stellar-sdk'
import {
  WALLET_ERROR_MESSAGES,
  WALLET_NOT_ALLOWED_MESSAGE,
  getKnownNetworkFromPassphrase,
  toWalletError,
  walletGateMessage,
} from '@/lib/walletErrors'

describe('toWalletError', () => {
  it.each([
    ['Freighter is not installed', 'extension-missing'],
    ['Freighter not available', 'extension-missing'],
    ['Freighter is locked', 'locked'],
    ['Wallet is locked', 'locked'],
    ['User rejected', 'request-rejected'],
    ['User declined access', 'request-rejected'],
    ['User denied access', 'request-rejected'],
    ['Origin is not allowed', 'request-rejected'],
    ['Failed to fetch', 'network-unavailable'],
    ['Network request timed out', 'network-unavailable'],
    ['Something else entirely', 'unknown'],
  ])('maps %j to %s', (message, code) => {
    expect(toWalletError(new Error(message)).code).toBe(code)
  })

  it('classifies non-Error values by their string form', () => {
    expect(toWalletError('wallet is locked').code).toBe('locked')
    expect(toWalletError(undefined).code).toBe('unknown')
    expect(toWalletError(null).code).toBe('unknown')
  })

  it('checks lock state before other patterns', () => {
    expect(toWalletError(new Error('Permission lock')).code).toBe('locked')
  })

  it('uses the shared message for each code', () => {
    expect(toWalletError(new Error('Freighter is not installed'))).toEqual({
      code: 'extension-missing',
      message: WALLET_ERROR_MESSAGES['extension-missing'],
    })
    expect(toWalletError(new Error('Freighter is locked'))).toEqual({
      code: 'locked',
      message: 'Wallet is locked',
    })
    expect(toWalletError(new Error('User rejected'))).toEqual({
      code: 'request-rejected',
      message: 'Connection rejected',
    })
    expect(toWalletError(new Error('Failed to fetch'))).toEqual({
      code: 'network-unavailable',
      message: WALLET_ERROR_MESSAGES['network-unavailable'],
    })
  })

  it('keeps the request-rejected code but uses the not-allowed wording for denied access', () => {
    expect(toWalletError(new Error('User denied access'))).toEqual({
      code: 'request-rejected',
      message: WALLET_NOT_ALLOWED_MESSAGE,
    })
  })
})

describe('walletGateMessage', () => {
  it('asks the user to connect when there is no wallet error', () => {
    expect(walletGateMessage(null, 'save contracts')).toBe(
      'Connect your Freighter wallet to save contracts',
    )
  })

  it('surfaces the wallet error message when there is one', () => {
    expect(walletGateMessage(toWalletError(new Error('Freighter is locked')), 'save contracts')).toBe(
      'Wallet is locked',
    )
  })
})

describe('getKnownNetworkFromPassphrase', () => {
  it('recognises the three Stellar networks', () => {
    expect(getKnownNetworkFromPassphrase(Networks.PUBLIC)).toBe('PUBLIC')
    expect(getKnownNetworkFromPassphrase(Networks.TESTNET)).toBe('TESTNET')
    expect(getKnownNetworkFromPassphrase(Networks.FUTURENET)).toBe('FUTURENET')
  })

  it('treats anything else as a custom network', () => {
    expect(getKnownNetworkFromPassphrase('Custom Network ; 2024')).toBe('CUSTOM')
    expect(getKnownNetworkFromPassphrase('')).toBe('CUSTOM')
    expect(getKnownNetworkFromPassphrase(null)).toBe('CUSTOM')
    expect(getKnownNetworkFromPassphrase(undefined)).toBe('CUSTOM')
  })
})
