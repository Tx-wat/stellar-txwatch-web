// @vitest-environment jsdom
/**
 * The wallet connection machine (issue #761): one owner for connection state and
 * one error taxonomy, exercised against simulated Freighter failures.
 */
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Networks } from '@stellar/stellar-sdk'
import {
  getNetworkDetails,
  getPublicKey,
  isConnected,
  requestAccess,
} from '@stellar/freighter-api'
import { STORAGE_KEYS } from '@/lib/storageKeys'
import {
  WALLET_MAX_BACKOFF_FACTOR,
  useWalletConnection,
} from '@/hooks/useWalletConnection'

vi.mock('@stellar/freighter-api', () => ({
  isConnected: vi.fn(),
  requestAccess: vi.fn(),
  getPublicKey: vi.fn(),
  getNetworkDetails: vi.fn(),
  signTransaction: vi.fn(),
}))

const mockIsConnected = vi.mocked(isConnected) as unknown as ReturnType<typeof vi.fn>
const mockRequestAccess = vi.mocked(requestAccess) as unknown as ReturnType<typeof vi.fn>
const mockGetPublicKey = vi.mocked(getPublicKey) as unknown as ReturnType<typeof vi.fn>
const mockGetNetworkDetails = vi.mocked(getNetworkDetails) as unknown as ReturnType<typeof vi.fn>

const KEY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'

describe('useWalletConnection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    mockIsConnected.mockResolvedValue(true)
    mockGetPublicKey.mockResolvedValue(KEY)
    mockRequestAccess.mockResolvedValue(KEY)
    mockGetNetworkDetails.mockResolvedValue({ networkPassphrase: Networks.TESTNET })
  })

  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  describe('states', () => {
    it('starts disconnected before the first read finishes', () => {
      const { result } = renderHook(() => useWalletConnection(60_000))

      expect(result.current.state).toBe('disconnected')
      expect(result.current.isConnected).toBe(false)
    })

    it('is connected with the public key and network when Freighter is ready', async () => {
      const { result } = renderHook(() => useWalletConnection(60_000))

      await waitFor(() => expect(result.current.state).toBe('connected'))
      expect(result.current.publicKey).toBe(KEY)
      expect(result.current.network).toBe('TESTNET')
      expect(result.current.isConnected).toBe(true)
      expect(result.current.error).toBeNull()
      expect(localStorage.getItem(STORAGE_KEYS.FREIGHTER_PUBLIC_KEY)).toBe(KEY)
    })

    it('stays connected when the network cannot be read', async () => {
      mockGetNetworkDetails.mockRejectedValue(new Error('RPC down'))

      const { result } = renderHook(() => useWalletConnection(60_000))

      await waitFor(() => expect(result.current.state).toBe('connected'))
      expect(result.current.network).toBeNull()
      expect(result.current.isNetworkMismatch).toBe(false)
    })

    it('reports network-mismatch (still connected) for a custom network', async () => {
      mockGetNetworkDetails.mockResolvedValue({ networkPassphrase: 'Custom Network ; 2024' })

      const { result } = renderHook(() => useWalletConnection(60_000))

      await waitFor(() => expect(result.current.state).toBe('network-mismatch'))
      expect(result.current.isNetworkMismatch).toBe(true)
      expect(result.current.isConnected).toBe(true)
      expect(result.current.publicKey).toBe(KEY)
      expect(result.current.network).toBe('CUSTOM')
    })

    it('is disconnected when Freighter has no active connection', async () => {
      mockIsConnected.mockResolvedValue(false)

      const { result } = renderHook(() => useWalletConnection(60_000))

      await waitFor(() => expect(mockIsConnected).toHaveBeenCalled())
      expect(result.current.state).toBe('disconnected')
      expect(result.current.error).toBeNull()
      expect(localStorage.getItem(STORAGE_KEYS.FREIGHTER_PUBLIC_KEY)).toBeNull()
    })
  })

  describe('simulated wallet failures', () => {
    it('maps a missing extension to undetected / extension-missing', async () => {
      mockIsConnected.mockRejectedValue(new Error('Freighter is not installed'))

      const { result } = renderHook(() => useWalletConnection(60_000))

      await waitFor(() => expect(result.current.state).toBe('undetected'))
      expect(result.current.error).toEqual({
        code: 'extension-missing',
        message: 'Freighter not installed - install the extension and reload',
      })
      expect(result.current.errorMessage).toBe('Freighter not installed - install the extension and reload')
    })

    it('maps a locked wallet (rejected key request) to locked / locked', async () => {
      mockGetPublicKey.mockRejectedValue(new Error('Freighter is locked'))

      const { result } = renderHook(() => useWalletConnection(60_000))

      await waitFor(() => expect(result.current.state).toBe('locked'))
      expect(result.current.isLocked).toBe(true)
      expect(result.current.isConnected).toBe(false)
      expect(result.current.publicKey).toBeNull()
      expect(result.current.error).toEqual({ code: 'locked', message: 'Wallet is locked' })
    })

    it('maps a locked wallet (empty key) to locked / locked', async () => {
      mockGetPublicKey.mockResolvedValue('')

      const { result } = renderHook(() => useWalletConnection(60_000))

      await waitFor(() => expect(result.current.state).toBe('locked'))
      expect(result.current.error?.code).toBe('locked')
    })

    it('clears the cached key when the wallet becomes locked', async () => {
      const { result } = renderHook(() => useWalletConnection(60_000))
      await waitFor(() => expect(result.current.state).toBe('connected'))
      expect(localStorage.getItem(STORAGE_KEYS.FREIGHTER_PUBLIC_KEY)).toBe(KEY)

      mockGetPublicKey.mockRejectedValue(new Error('Freighter is locked'))
      await act(async () => {
        await result.current.refresh()
      })

      expect(result.current.state).toBe('locked')
      expect(localStorage.getItem(STORAGE_KEYS.FREIGHTER_PUBLIC_KEY)).toBeNull()
    })

    it('maps denied access to error / request-rejected', async () => {
      mockGetPublicKey.mockRejectedValue(new Error('User denied access'))

      const { result } = renderHook(() => useWalletConnection(60_000))

      await waitFor(() => expect(result.current.state).toBe('error'))
      expect(result.current.error?.code).toBe('request-rejected')
    })

    it('maps an unreachable network to error / network-unavailable', async () => {
      mockIsConnected.mockRejectedValue(new TypeError('Failed to fetch'))

      const { result } = renderHook(() => useWalletConnection(60_000))

      await waitFor(() => expect(result.current.state).toBe('error'))
      expect(result.current.error?.code).toBe('network-unavailable')
    })
  })

  describe('connect()', () => {
    beforeEach(() => {
      mockIsConnected.mockResolvedValue(false)
    })

    it('connects when Freighter grants access', async () => {
      const { result } = renderHook(() => useWalletConnection(60_000))
      await waitFor(() => expect(mockIsConnected).toHaveBeenCalled())

      mockIsConnected.mockResolvedValue(true)
      let outcome: Awaited<ReturnType<typeof result.current.connect>> | undefined
      await act(async () => {
        outcome = await result.current.connect()
      })

      expect(outcome).toEqual({ ok: true, publicKey: KEY })
      expect(result.current.state).toBe('connected')
      expect(result.current.publicKey).toBe(KEY)
      expect(result.current.connecting).toBe(false)
    })

    it('returns request-rejected when the user rejects', async () => {
      mockRequestAccess.mockRejectedValue(new Error('User rejected'))
      const { result } = renderHook(() => useWalletConnection(60_000))

      let outcome: Awaited<ReturnType<typeof result.current.connect>> | undefined
      await act(async () => {
        outcome = await result.current.connect()
      })

      expect(outcome).toEqual({
        ok: false,
        error: { code: 'request-rejected', message: 'Connection rejected' },
      })
      expect(result.current.error?.code).toBe('request-rejected')
      expect(result.current.isConnected).toBe(false)
    })

    it('returns locked when the wallet is locked', async () => {
      mockRequestAccess.mockRejectedValue(new Error('Wallet is locked'))
      const { result } = renderHook(() => useWalletConnection(60_000))

      let outcome: Awaited<ReturnType<typeof result.current.connect>> | undefined
      await act(async () => {
        outcome = await result.current.connect()
      })

      expect(outcome).toEqual({ ok: false, error: { code: 'locked', message: 'Wallet is locked' } })
    })

    it('returns extension-missing when Freighter is not installed', async () => {
      mockRequestAccess.mockRejectedValue(new Error('Freighter is not installed'))
      const { result } = renderHook(() => useWalletConnection(60_000))

      let outcome: Awaited<ReturnType<typeof result.current.connect>> | undefined
      await act(async () => {
        outcome = await result.current.connect()
      })

      expect(outcome && !outcome.ok && outcome.error.code).toBe('extension-missing')
    })

    it('clears the previous connect error when trying again', async () => {
      mockRequestAccess.mockRejectedValueOnce(new Error('User rejected'))
      const { result } = renderHook(() => useWalletConnection(60_000))

      await act(async () => {
        await result.current.connect()
      })
      expect(result.current.error?.code).toBe('request-rejected')

      mockIsConnected.mockResolvedValue(true)
      await act(async () => {
        await result.current.connect()
      })

      expect(result.current.error).toBeNull()
      expect(result.current.state).toBe('connected')
    })
  })

  describe('disconnect()', () => {
    it('disconnects and is not silently reconnected by polling', async () => {
      const { result } = renderHook(() => useWalletConnection(10))
      await waitFor(() => expect(result.current.state).toBe('connected'))

      act(() => {
        result.current.disconnect()
      })
      expect(result.current.state).toBe('disconnected')
      expect(result.current.publicKey).toBeNull()
      expect(localStorage.getItem(STORAGE_KEYS.FREIGHTER_PUBLIC_KEY)).toBeNull()

      await new Promise((resolve) => setTimeout(resolve, 80))
      expect(result.current.state).toBe('disconnected')
    })

    it('connects again after a disconnect', async () => {
      const { result } = renderHook(() => useWalletConnection(60_000))
      await waitFor(() => expect(result.current.state).toBe('connected'))

      act(() => {
        result.current.disconnect()
      })
      await act(async () => {
        await result.current.connect()
      })

      expect(result.current.state).toBe('connected')
    })
  })

  describe('single owner', () => {
    it('shares one state between every consumer', async () => {
      const first = renderHook(() => useWalletConnection(60_000))
      const second = renderHook(() => useWalletConnection(60_000))
      await waitFor(() => expect(first.result.current.state).toBe('connected'))
      await waitFor(() => expect(second.result.current.state).toBe('connected'))

      act(() => {
        first.result.current.disconnect()
      })

      expect(second.result.current.state).toBe('disconnected')
      expect(second.result.current.publicKey).toBeNull()
    })

    it('resets when the last consumer unmounts', async () => {
      const first = renderHook(() => useWalletConnection(60_000))
      await waitFor(() => expect(first.result.current.state).toBe('connected'))
      act(() => {
        first.result.current.disconnect()
      })
      first.unmount()

      const second = renderHook(() => useWalletConnection(60_000))
      await waitFor(() => expect(second.result.current.state).toBe('connected'))
    })
  })

  describe('polling and backoff', () => {
    it('detects a lock on the next poll and recovers when unlocked', async () => {
      const { result } = renderHook(() => useWalletConnection(20))
      await waitFor(() => expect(result.current.state).toBe('connected'))

      mockGetPublicKey.mockRejectedValue(new Error('Freighter is locked'))
      await waitFor(() => expect(result.current.state).toBe('locked'))

      mockGetPublicKey.mockResolvedValue(KEY)
      await waitFor(() => expect(result.current.state).toBe('connected'))
    })

    it('keeps polling a locked wallet at the base interval', async () => {
      vi.useFakeTimers()
      mockGetPublicKey.mockRejectedValue(new Error('Freighter is locked'))

      renderHook(() => useWalletConnection(100))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      const afterMount = mockIsConnected.mock.calls.length

      await act(async () => {
        await vi.advanceTimersByTimeAsync(100 * 5)
      })

      expect(mockIsConnected.mock.calls.length - afterMount).toBe(5)
    })

    it('backs off repeated hard failures up to the maximum factor', async () => {
      vi.useFakeTimers()
      mockIsConnected.mockRejectedValue(new Error('Freighter is not installed'))
      const base = 100

      renderHook(() => useWalletConnection(base))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(mockIsConnected).toHaveBeenCalledTimes(1)

      // First tick still fires after the base interval (the timer was armed before any failure).
      await act(async () => {
        await vi.advanceTimersByTimeAsync(base)
      })
      expect(mockIsConnected).toHaveBeenCalledTimes(2)

      // After two failures the next delay is capped at the maximum backoff factor.
      const capped = base * WALLET_MAX_BACKOFF_FACTOR
      await act(async () => {
        await vi.advanceTimersByTimeAsync(capped - 1)
      })
      expect(mockIsConnected).toHaveBeenCalledTimes(2)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1)
      })
      expect(mockIsConnected).toHaveBeenCalledTimes(3)
    })
  })
})
