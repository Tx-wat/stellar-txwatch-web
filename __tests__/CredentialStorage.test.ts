// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearApiKey,
  getApiKey,
  getApiKeyStorageMode,
  setApiKey,
  setApiKeyStorageMode,
} from '@/lib/credentialStorage'

describe('credential storage mode', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('persists a session key for the tab and removes it on tab close', () => {
    setApiKey('session-secret', 'session')

    expect(getApiKey()).toBe('session-secret')
    expect(getApiKeyStorageMode()).toBe('session')
    expect(sessionStorage.getItem('txwatch_api_key')).toBe('session-secret')

    sessionStorage.clear()
    expect(getApiKey()).toBeNull()
  })

  it('keeps existing local credentials on the default local mode', () => {
    localStorage.setItem('txwatch_api_key', 'existing-secret')

    expect(getApiKey()).toBe('existing-secret')
    expect(getApiKeyStorageMode()).toBe('local')
  })

  it('migrates a credential once across storage modes', () => {
    setApiKey('move-me', 'local')

    expect(setApiKeyStorageMode('session')).toBe(true)
    expect(localStorage.getItem('txwatch_api_key')).toBeNull()
    expect(sessionStorage.getItem('txwatch_api_key')).toBe('move-me')
    expect(setApiKeyStorageMode('session')).toBe(false)

    expect(setApiKeyStorageMode('local')).toBe(true)
    expect(localStorage.getItem('txwatch_api_key')).toBe('move-me')
    expect(sessionStorage.getItem('txwatch_api_key')).toBeNull()
  })

  it('clear removes credentials from both storage areas', () => {
    setApiKey('secret', 'session')
    clearApiKey()

    expect(localStorage.getItem('txwatch_api_key')).toBeNull()
    expect(sessionStorage.getItem('txwatch_api_key')).toBeNull()
  })
})
