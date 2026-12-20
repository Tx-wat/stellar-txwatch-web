'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { getNetworkDetails, getPublicKey, isConnected, requestAccess } from '@stellar/freighter-api'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import {
  getKnownNetworkFromPassphrase,
  toWalletError,
  walletError,
  type KnownNetwork,
  type WalletError,
} from '@/lib/walletErrors'

/**
 * The single owner of wallet connection state.
 *
 * States:
 * - `undetected`       Freighter is not installed / not reachable
 * - `disconnected`     Freighter is available but this site has no active connection
 * - `locked`           Freighter is installed but locked
 * - `connected`        a public key is available on a known Stellar network
 * - `network-mismatch` a public key is available but the wallet is on a custom network
 * - `error`            any other failure (see `error.code`)
 *
 * Every consumer (connect button, status badge, form gating) reads the same
 * module-level store, so there is one poll loop and one error taxonomy.
 */
export type WalletState =
  | 'undetected'
  | 'disconnected'
  | 'locked'
  | 'connected'
  | 'network-mismatch'
  | 'error'

export interface WalletSnapshot {
  state: WalletState
  publicKey: string | null
  networkPassphrase: string | null
  network: KnownNetwork | null
  /** The failure behind `locked` / `undetected` / `error`, or a failed connect attempt. */
  error: WalletError | null
  /** True while a user-initiated connect request is pending. */
  connecting: boolean
}

export type ConnectResult =
  | { ok: true; publicKey: string }
  | { ok: false; error: WalletError }

export const WALLET_POLL_INTERVAL_MS = 5000
/** Failed polls (`undetected` / `error`) back off up to this multiple of the base interval. */
export const WALLET_MAX_BACKOFF_FACTOR = 4

type Polled = Omit<WalletSnapshot, 'connecting'>

const EMPTY: Polled = {
  state: 'disconnected',
  publicKey: null,
  networkPassphrase: null,
  network: null,
  error: null,
}

/* ------------------------------ selectors ------------------------------ */

export const selectIsConnected = (s: WalletSnapshot) =>
  s.state === 'connected' || s.state === 'network-mismatch'
export const selectIsLocked = (s: WalletSnapshot) => s.state === 'locked'
export const selectIsNetworkMismatch = (s: WalletSnapshot) => s.state === 'network-mismatch'
export const selectErrorMessage = (s: WalletSnapshot) => s.error?.message ?? null

/* ------------------------------- storage ------------------------------- */

function forgetCachedKey() {
  window.__freighterPublicKey = null
  try {
    localStorage.removeItem(STORAGE_KEYS.FREIGHTER_PUBLIC_KEY)
  } catch {
    // Storage may be unavailable (private browsing); the in-memory state is enough.
  }
}

function rememberCachedKey(key: string) {
  window.__freighterPublicKey = key
  try {
    localStorage.setItem(STORAGE_KEYS.FREIGHTER_PUBLIC_KEY, key)
  } catch {
    // Storage may be unavailable (private browsing); the in-memory state is enough.
  }
}

/* ---------------------------- wallet adapter ---------------------------- */

/** Network detection is best-effort: a missing API is not a mismatch. */
async function readNetworkPassphrase(): Promise<string | null> {
  try {
    const injected = window.freighter
    if (injected?.getNetworkDetails) {
      return (await injected.getNetworkDetails())?.networkPassphrase ?? null
    }
    if (injected?.getNetwork) {
      return (await injected.getNetwork()) ?? null
    }
    return (await getNetworkDetails())?.networkPassphrase ?? null
  } catch {
    return null
  }
}

function stateForError(error: WalletError): WalletState {
  if (error.code === 'locked') return 'locked'
  if (error.code === 'extension-missing') return 'undetected'
  return 'error'
}

async function readWallet(): Promise<Polled> {
  try {
    const injected = typeof window !== 'undefined' ? window.freighter : undefined
    const connected = injected ? await injected.isConnected() : await isConnected()

    if (!connected) {
      forgetCachedKey()
      return EMPTY
    }

    const key = injected ? await injected.getPublicKey() : await getPublicKey()
    if (!key) {
      forgetCachedKey()
      return { ...EMPTY, state: 'locked', error: walletError('locked') }
    }

    rememberCachedKey(key)
    const networkPassphrase = await readNetworkPassphrase()
    const network = networkPassphrase ? getKnownNetworkFromPassphrase(networkPassphrase) : null
    return {
      state: network === 'CUSTOM' ? 'network-mismatch' : 'connected',
      publicKey: key,
      networkPassphrase,
      network,
      error: null,
    }
  } catch (cause) {
    forgetCachedKey()
    const error = toWalletError(cause)
    return { ...EMPTY, state: stateForError(error), error }
  }
}

/* -------------------------------- store -------------------------------- */

let polled: Polled = EMPTY
let connectError: WalletError | null = null
let connecting = false
// Set by `disconnect()`: polling must not silently reconnect until the user connects again.
let dismissed = false
let inFlight: Promise<void> | null = null
let consecutiveFailures = 0

let snapshot: WalletSnapshot = { ...EMPTY, connecting: false }
const listeners = new Set<() => void>()

function publish() {
  const next: WalletSnapshot = {
    ...polled,
    error: connectError ?? polled.error,
    connecting,
  }
  const unchanged =
    next.state === snapshot.state &&
    next.publicKey === snapshot.publicKey &&
    next.networkPassphrase === snapshot.networkPassphrase &&
    next.network === snapshot.network &&
    next.error?.code === snapshot.error?.code &&
    next.error?.message === snapshot.error?.message &&
    next.connecting === snapshot.connecting
  if (unchanged) return
  snapshot = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const getSnapshot = () => snapshot
const SERVER_SNAPSHOT: WalletSnapshot = { ...EMPTY, connecting: false }
const getServerSnapshot = () => SERVER_SNAPSHOT

/** Re-reads Freighter once. Concurrent calls share one in-flight read. */
export function refreshWallet(): Promise<void> {
  if (inFlight) return inFlight
  inFlight = (async () => {
    try {
      if (dismissed) return
      const next = await readWallet()
      if (dismissed) return
      polled = next
      if (next.state === 'connected' || next.state === 'network-mismatch') connectError = null
      consecutiveFailures =
        next.state === 'undetected' || next.state === 'error' ? consecutiveFailures + 1 : 0
      publish()
    } finally {
      inFlight = null
    }
  })()
  return inFlight
}

/** Asks Freighter for access (opens the extension prompt) and updates every consumer. */
export async function connectWallet(): Promise<ConnectResult> {
  dismissed = false
  connectError = null
  connecting = true
  publish()

  try {
    const injected = window.freighter
    const key = injected ? await injected.getPublicKey() : await requestAccess()
    if (!key) throw new Error('Connection rejected')

    rememberCachedKey(key)
    // A poll that started before access was granted would report stale state.
    if (inFlight) await inFlight
    await refreshWallet()
    connecting = false
    publish()
    return { ok: true, publicKey: key }
  } catch (cause) {
    const error = toWalletError(cause)
    connectError = error
    connecting = false
    publish()
    return { ok: false, error }
  }
}

export function disconnectWallet() {
  dismissed = true
  connectError = null
  connecting = false
  polled = EMPTY
  consecutiveFailures = 0
  forgetCachedKey()
  publish()
}

/* ------------------------------- polling ------------------------------- */

const intervals = new Map<number, number>()
let nextToken = 0
let timer: ReturnType<typeof setTimeout> | undefined

/**
 * Freighter does not emit an event when the user locks the extension, so the
 * status is re-checked periodically. A locked wallet is polled at the base rate
 * (that is the transition the poll exists to catch); repeated hard failures back
 * off exponentially up to `WALLET_MAX_BACKOFF_FACTOR` times the base interval.
 */
function nextDelay(): number {
  const base = Math.min(...Array.from(intervals.values()))
  const factor = Math.min(2 ** consecutiveFailures, WALLET_MAX_BACKOFF_FACTOR)
  return base * (consecutiveFailures > 0 ? factor : 1)
}

function schedule() {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  if (intervals.size === 0) return
  timer = setTimeout(async () => {
    await refreshWallet()
    schedule()
  }, nextDelay())
}

function resetStore() {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  polled = EMPTY
  connectError = null
  connecting = false
  dismissed = false
  consecutiveFailures = 0
  publish()
}

function register(intervalMs: number): () => void {
  const token = nextToken++
  intervals.set(token, intervalMs)
  schedule()
  void refreshWallet()
  return () => {
    intervals.delete(token)
    if (intervals.size === 0) resetStore()
    else schedule()
  }
}

/* --------------------------------- hook -------------------------------- */

export function useWalletConnection(pollIntervalMs: number = WALLET_POLL_INTERVAL_MS) {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  useEffect(() => register(pollIntervalMs), [pollIntervalMs])

  return {
    ...snap,
    isConnected: selectIsConnected(snap),
    isLocked: selectIsLocked(snap),
    isNetworkMismatch: selectIsNetworkMismatch(snap),
    errorMessage: selectErrorMessage(snap),
    refresh: refreshWallet,
    connect: connectWallet,
    disconnect: disconnectWallet,
  }
}
