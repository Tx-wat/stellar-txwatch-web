import { Networks } from '@stellar/stellar-sdk'

/**
 * Shared wallet error taxonomy. Every Freighter failure is mapped to one of
 * these codes exactly once (in `toWalletError`) so toasts, badges, the connect
 * button and form validation all show the same wording.
 */
export type WalletErrorCode =
  | 'extension-missing'
  | 'request-rejected'
  | 'locked'
  | 'network-unavailable'
  | 'unknown'

export interface WalletError {
  code: WalletErrorCode
  message: string
}

export const WALLET_ERROR_MESSAGES: Record<WalletErrorCode, string> = {
  'extension-missing': 'Freighter not installed - install the extension and reload',
  'request-rejected': 'Connection rejected',
  locked: 'Wallet is locked',
  'network-unavailable': 'Network unavailable - check your connection and try again',
  unknown: 'Connection rejected',
}

/** Message used when the user (or Freighter) explicitly denied access to the site. */
export const WALLET_NOT_ALLOWED_MESSAGE = 'Connection rejected / not allowed'

export function walletError(code: WalletErrorCode, message?: string): WalletError {
  return { code, message: message ?? WALLET_ERROR_MESSAGES[code] }
}

/** Classifies any thrown value into the wallet error taxonomy. */
export function toWalletError(error: unknown): WalletError {
  const text = error instanceof Error ? error.message : String(error ?? '')

  if (/lock/i.test(text)) return walletError('locked')
  if (/not installed|not available|not found|no wallet/i.test(text)) {
    return walletError('extension-missing')
  }
  if (/denied|not allowed|permission/i.test(text)) {
    return walletError('request-rejected', WALLET_NOT_ALLOWED_MESSAGE)
  }
  if (/reject|declin|cancel/i.test(text)) return walletError('request-rejected')
  if (/network|offline|timed? ?out|fetch/i.test(text)) return walletError('network-unavailable')
  return walletError('unknown')
}

/**
 * Validation message for forms that need a connected wallet. Explains the wallet
 * problem when there is one, otherwise asks the user to connect.
 */
export function walletGateMessage(error: WalletError | null, action: string): string {
  return error ? error.message : `Connect your Freighter wallet to ${action}`
}

export type KnownNetwork = 'PUBLIC' | 'TESTNET' | 'FUTURENET' | 'CUSTOM'

export function getKnownNetworkFromPassphrase(passphrase: string | null | undefined): KnownNetwork {
  switch (passphrase) {
    case Networks.PUBLIC:
      return 'PUBLIC'
    case Networks.TESTNET:
      return 'TESTNET'
    case Networks.FUTURENET:
      return 'FUTURENET'
    default:
      return 'CUSTOM'
  }
}
