import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The behaviour under test lives in lib/api.ts; its collaborators are mocked so the
// suite exercises only the wrapper (no localStorage, no Stellar endpoints, no network).
vi.mock('@/lib/stellar', () => ({
  HORIZON_URLS: {
    mainnet: 'https://horizon.example.com',
    testnet: 'https://horizon-testnet.example.com',
    futurenet: 'https://horizon-futurenet.example.com',
  },
  SOROBAN_RPC_URLS: {
    mainnet: 'https://rpc.example.com',
    testnet: 'https://rpc-testnet.example.com',
    futurenet: 'https://rpc-futurenet.example.com',
  },
  isValidUrl: vi.fn(() => true),
}))

vi.mock('@/lib/storage', () => ({
  getApiKey: vi.fn(() => null),
}))

const ORIGINAL_API_URL = process.env.NEXT_PUBLIC_API_URL

interface LoadOptions {
  baseUrl?: string
  apiKey?: string | null
}

/**
 * `lib/api.ts` reads the base URL once at import time, so each scenario loads a
 * fresh copy of the module with the environment it needs.
 */
async function loadApi({ baseUrl = 'https://api.example.com', apiKey = null }: LoadOptions = {}) {
  process.env.NEXT_PUBLIC_API_URL = baseUrl
  vi.resetModules()
  const storage = await import('@/lib/storage')
  vi.mocked(storage.getApiKey).mockReturnValue(apiKey)
  return import('@/lib/api')
}

function okResponse(body: unknown) {
  return { ok: true, status: 200, json: () => Promise.resolve(body) }
}

function errorResponse(status: number, text: string) {
  return { ok: false, status, text: () => Promise.resolve(text) }
}

function stubFetch(impl: (...args: unknown[]) => unknown) {
  const fetchMock = vi.fn(impl)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function lastCall(fetchMock: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
  return { url: url as string, init: init as RequestInit & { headers: Record<string, string> } }
}

describe('apiFetch', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    if (ORIGINAL_API_URL === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL
    } else {
      process.env.NEXT_PUBLIC_API_URL = ORIGINAL_API_URL
    }
  })

  describe('success path', () => {
    it('returns the parsed JSON body', async () => {
      const { apiFetch } = await loadApi()
      stubFetch(() => Promise.resolve(okResponse({ id: 1, name: 'treasury' })))

      await expect(apiFetch('/contracts/1')).resolves.toEqual({ id: 1, name: 'treasury' })
    })

    it('defaults Content-Type to application/json', async () => {
      const { apiFetch } = await loadApi()
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts')

      expect(lastCall(fetchMock).init.headers['Content-Type']).toBe('application/json')
    })

    it('forwards method and body untouched', async () => {
      const { apiFetch } = await loadApi()
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts', { method: 'POST', body: '{"id":"C1"}' })

      const { init } = lastCall(fetchMock)
      expect(init.method).toBe('POST')
      expect(init.body).toBe('{"id":"C1"}')
    })
  })

  describe('base URL composition', () => {
    it('joins the configured base URL and the path', async () => {
      const { apiFetch } = await loadApi({ baseUrl: 'https://api.example.com' })
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts')

      expect(lastCall(fetchMock).url).toBe('https://api.example.com/contracts')
    })

    it('does not double the slash when the base URL has a trailing slash', async () => {
      const { apiFetch } = await loadApi({ baseUrl: 'https://api.example.com/' })
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts')

      expect(lastCall(fetchMock).url).toBe('https://api.example.com/contracts')
    })

    it('does not double the slash when the base URL has several trailing slashes', async () => {
      const { apiFetch } = await loadApi({ baseUrl: 'https://api.example.com///' })
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts')

      expect(lastCall(fetchMock).url).toBe('https://api.example.com/contracts')
    })

    it('keeps a path prefix on the base URL', async () => {
      const { apiFetch } = await loadApi({ baseUrl: 'https://api.example.com/v1/' })
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts')

      expect(lastCall(fetchMock).url).toBe('https://api.example.com/v1/contracts')
    })

    it('uses the bare path when no base URL is configured', async () => {
      const { apiFetch, isApiConfigured } = await loadApi({ baseUrl: '' })
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts')

      expect(isApiConfigured()).toBe(false)
      expect(lastCall(fetchMock).url).toBe('/contracts')
    })

    it('reports the API as configured when a base URL is set', async () => {
      const { isApiConfigured } = await loadApi({ baseUrl: 'https://api.example.com/' })

      expect(isApiConfigured()).toBe(true)
    })
  })

  describe('auth header injection', () => {
    it('adds a bearer Authorization header when an API key is stored', async () => {
      const { apiFetch } = await loadApi({ apiKey: 'secret-key' })
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts')

      expect(lastCall(fetchMock).init.headers['Authorization']).toBe('Bearer secret-key')
    })

    it('omits the Authorization header when no API key is stored', async () => {
      const { apiFetch } = await loadApi({ apiKey: null })
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts')

      expect(lastCall(fetchMock).init.headers).not.toHaveProperty('Authorization')
    })

    it('treats an empty stored key as absent', async () => {
      const { apiFetch } = await loadApi({ apiKey: '' })
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts')

      expect(lastCall(fetchMock).init.headers).not.toHaveProperty('Authorization')
    })

    it('lets the stored key win over a caller-supplied Authorization header', async () => {
      const { apiFetch } = await loadApi({ apiKey: 'stored-key' })
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts', { headers: { Authorization: 'Bearer caller-key' } })

      expect(lastCall(fetchMock).init.headers['Authorization']).toBe('Bearer stored-key')
    })
  })

  describe('caller headers', () => {
    it('merges custom headers from a plain object', async () => {
      const { apiFetch } = await loadApi()
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts', { headers: { 'X-Custom': 'value' } })

      expect(lastCall(fetchMock).init.headers).toMatchObject({
        'Content-Type': 'application/json',
        'X-Custom': 'value',
      })
    })

    it('merges custom headers from a Headers instance', async () => {
      const { apiFetch } = await loadApi()
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts', { headers: new Headers({ 'x-custom': 'value' }) })

      expect(lastCall(fetchMock).init.headers['x-custom']).toBe('value')
    })

    it('merges custom headers from an array of pairs', async () => {
      const { apiFetch } = await loadApi()
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts', { headers: [['X-Custom', 'value']] })

      expect(lastCall(fetchMock).init.headers['X-Custom']).toBe('value')
    })

    it('keeps a caller-supplied Content-Type (any casing) instead of the default', async () => {
      const { apiFetch } = await loadApi()
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))

      await apiFetch('/contracts', { headers: { 'content-type': 'text/plain' } })

      const { headers } = lastCall(fetchMock).init
      expect(headers['content-type']).toBe('text/plain')
      expect(headers).not.toHaveProperty('Content-Type')
    })
  })

  describe('error body parsing', () => {
    it('uses the message field of a JSON error body', async () => {
      const { apiFetch } = await loadApi()
      stubFetch(() => Promise.resolve(errorResponse(400, '{"message":"Contract already exists"}')))

      await expect(apiFetch('/contracts')).rejects.toThrow(new Error('Contract already exists'))
    })

    it('uses the error field of a JSON error body when there is no message', async () => {
      const { apiFetch } = await loadApi()
      stubFetch(() => Promise.resolve(errorResponse(401, '{"error":"Invalid API key"}')))

      await expect(apiFetch('/contracts')).rejects.toThrow(new Error('Invalid API key'))
    })

    it('prefers message over error when both are present', async () => {
      const { apiFetch } = await loadApi()
      stubFetch(() => Promise.resolve(errorResponse(422, '{"message":"Bad rule","error":"validation_failed"}')))

      await expect(apiFetch('/contracts')).rejects.toThrow(new Error('Bad rule'))
    })

    it('falls back to the raw text for a JSON body without message or error', async () => {
      const { apiFetch } = await loadApi()
      stubFetch(() => Promise.resolve(errorResponse(400, '{"code":42}')))

      await expect(apiFetch('/contracts')).rejects.toThrow(new Error('{"code":42}'))
    })

    it('uses a plain-text body verbatim', async () => {
      const { apiFetch } = await loadApi()
      stubFetch(() => Promise.resolve(errorResponse(502, 'Bad Gateway')))

      await expect(apiFetch('/contracts')).rejects.toThrow(new Error('Bad Gateway'))
    })

    it('uses a non-object JSON body verbatim', async () => {
      const { apiFetch } = await loadApi()
      stubFetch(() => Promise.resolve(errorResponse(400, '"nope"')))

      await expect(apiFetch('/contracts')).rejects.toThrow(new Error('"nope"'))
    })

    it('reports the status code when the error body is empty', async () => {
      const { apiFetch } = await loadApi()
      stubFetch(() => Promise.resolve(errorResponse(503, '')))

      await expect(apiFetch('/contracts')).rejects.toThrow(new Error('HTTP 503'))
    })
  })

  describe('offline and abort handling', () => {
    it('maps a fetch TypeError to the offline message', async () => {
      const { apiFetch } = await loadApi()
      stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))

      await expect(apiFetch('/contracts')).rejects.toThrow(
        new Error('Network offline — check your internet connection'),
      )
    })

    it('rethrows non-TypeError failures unchanged', async () => {
      const { apiFetch } = await loadApi()
      const failure = new Error('DNS exploded')
      stubFetch(() => Promise.reject(failure))

      await expect(apiFetch('/contracts')).rejects.toBe(failure)
    })

    it('passes the caller AbortSignal to fetch', async () => {
      const { apiFetch } = await loadApi()
      const fetchMock = stubFetch(() => Promise.resolve(okResponse({})))
      const controller = new AbortController()

      await apiFetch('/contracts', { signal: controller.signal })

      expect(lastCall(fetchMock).init.signal).toBe(controller.signal)
    })

    it('propagates an aborted request as the original AbortError, not as offline', async () => {
      const { apiFetch } = await loadApi()
      const controller = new AbortController()
      const abortError = new DOMException('The operation was aborted', 'AbortError')
      stubFetch((_url, init) => {
        const signal = (init as RequestInit).signal as AbortSignal
        return signal.aborted ? Promise.reject(abortError) : Promise.resolve(okResponse({}))
      })

      controller.abort()

      const rejection = await apiFetch('/contracts', { signal: controller.signal }).catch((e: unknown) => e)
      expect(rejection).toBe(abortError)
      expect((rejection as Error).name).toBe('AbortError')
    })
  })
})
