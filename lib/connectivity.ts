/**
 * App-wide connectivity store. `true` means offline.
 *
 * Fed by the browser's online/offline events and by the API wrapper:
 * a network-layer fetch failure while `navigator.onLine` is false marks the app
 * offline, and any request that reaches the server marks it online again.
 *
 * LocalStorage-only flows never call the network, so they are unaffected.
 */
type Listener = () => void

const listeners = new Set<Listener>()
let offline = false
let installed = false

function notify(): void {
  listeners.forEach((listener) => listener())
}

function ensureInstalled(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  offline = typeof navigator !== 'undefined' && navigator.onLine === false
  window.addEventListener('offline', () => setOffline(true))
  window.addEventListener('online', () => setOffline(false))
}

export function setOffline(next: boolean): void {
  if (next === offline) return
  offline = next
  notify()
}

/** Current offline state (true = offline). Safe to call during render. */
export function getConnectivitySnapshot(): boolean {
  return offline
}

export function subscribeConnectivity(listener: Listener): () => void {
  ensureInstalled()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Called by the API wrapper when a request fails at the network layer. */
export function reportNetworkFailure(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setOffline(true)
  }
}

/** Called by the API wrapper when a request receives any HTTP response. */
export function reportNetworkSuccess(): void {
  setOffline(false)
}
