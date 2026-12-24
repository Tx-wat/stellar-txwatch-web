/**
 * Wallet types — single declaration site for wallet state, status, error
 * taxonomy, and the window-freighter API surface.
 *
 * Hooks and components should import wallet-related types from this module
 * rather than declaring overlapping shapes locally.
 */

/* -------------------------------------------------------------------------- */
/* Status taxonomy                                                            */
/* -------------------------------------------------------------------------- */

/** Connection lifecycle status for a wallet provider. */
export type WalletStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

/** Sync status for wallet state (e.g. balance/account refresh). */
export type WalletSyncStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'error';

/** Network status reported by the wallet provider. */
export type WalletNetworkStatus =
  | 'unknown'
  | 'online'
  | 'offline';

/* -------------------------------------------------------------------------- */
/* Error taxonomy                                                             */
/* -------------------------------------------------------------------------- */

/** Machine-readable wallet error codes. */
export type WalletErrorCode =
  | 'NOT_INSTALLED'
  | 'USER_REJECTED'
  | 'NETWORK_MISMATCH'
  | 'CONNECTION_FAILED'
  | 'DISCONNECTED'
  | 'SIGN_FAILED'
  | 'UNKNOWN';

/** Structured wallet error shape surfaced to hooks and components. */
export interface WalletError {
  code: WalletErrorCode;
  message: string;
  /** Optional underlying cause (e.g. provider error). */
  cause?: unknown;
}

/* -------------------------------------------------------------------------- */
/* State shapes                                                               */
/* -------------------------------------------------------------------------- */

/** Account information exposed by the wallet. */
export interface WalletAccount {
  address: string;
  /** Optional human-readable label. */
  name?: string;
}

/** Network information exposed by the wallet. */
export interface WalletNetwork {
  /** Network passphrase, if available. */
  passphrase?: string;
  /** Network identifier (e.g. 'PUBLIC', 'TESTNET'). */
  id?: string;
}

/** Core wallet connection state. */
export interface WalletState {
  status: WalletStatus;
  syncStatus: WalletSyncStatus;
  networkStatus: WalletNetworkStatus;
  account: WalletAccount | null;
  network: WalletNetwork | null;
  error: WalletError | null;
}

/** Initial/idle wallet state. */
export const INITIAL_WALLET_STATE: WalletState = {
  status: 'idle',
  syncStatus: 'idle',
  networkStatus: 'unknown',
  account: null,
  network: null,
  error: null,
};

/* -------------------------------------------------------------------------- */
/* Window-freighter API surface                                               */
/* -------------------------------------------------------------------------- */

/** Result of a freighter connection request. */
export interface FreighterConnectResult {
  address: string;
  error?: string;
}

/** Result of a freighter network request. */
export interface FreighterNetworkResult {
  network?: string;
  networkPassphrase?: string;
  error?: string;
}

/** Result of a freighter signing request. */
export interface FreighterSignResult {
  signedXdr?: string;
  error?: string;
}

/** Minimal freighter API surface exposed on `window.freighterApi`. */
export interface FreighterApi {
  isConnected: () => Promise<{ isConnected: boolean; error?: string }>;
  getPublicKey: () => Promise<string>;
  getNetwork: () => Promise<FreighterNetworkResult>;
  signTransaction: (
    xdr: string,
    opts?: { network?: string; networkPassphrase?: string }
  ) => Promise<FreighterSignResult>;
  requestAccess?: () => Promise<FreighterConnectResult>;
}

/** Global window augmentation for the freighter API adapter boundary. */
export interface WindowWithFreighter extends Window {
  freighterApi?: FreighterApi;
  freighter?: FreighterApi;
}

/* -------------------------------------------------------------------------- */
/* Union set                                                                  */
/* -------------------------------------------------------------------------- */

/** Union of all wallet-related types exported from this module. */
export type WalletType =
  | WalletStatus
  | WalletSyncStatus
  | WalletNetworkStatus
  | WalletErrorCode
  | WalletError
  | WalletAccount
  | WalletNetwork
  | WalletState
  | FreighterConnectResult
  | FreighterNetworkResult
  | FreighterSignResult
  | FreighterApi
  | WindowWithFreighter;