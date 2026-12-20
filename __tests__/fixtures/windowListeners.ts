import { vi } from 'vitest'

/**
 * Watches `window.addEventListener` / `removeEventListener` (calling through to
 * the real ones) so a test can assert that a component or hook removed every
 * listener it added. Call `restore()` when done.
 */
export function trackWindowListeners() {
  const add = vi.spyOn(window, 'addEventListener')
  const remove = vi.spyOn(window, 'removeEventListener')

  return {
    /** Event types whose listener was added and never removed. */
    outstanding(): string[] {
      return add.mock.calls
        .filter(([type, listener]) => !remove.mock.calls.some(([t, l]) => t === type && l === listener))
        .map(([type]) => type)
    },
    /** Event types added so far. */
    added(): string[] {
      return add.mock.calls.map(([type]) => type)
    },
    restore() {
      add.mockRestore()
      remove.mockRestore()
    },
  }
}
