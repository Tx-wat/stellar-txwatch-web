import { STORAGE_KEYS } from '@/lib/storageKeys'

export type CredentialStorageMode = 'local' | 'session'

type CredentialConfig = {
  valueKey: string
  modeKey: string
  settingsKey: 'apiKeyStorageMode' | 'streamTokenStorageMode'
}

const API_KEY_CONFIG: CredentialConfig = {
  valueKey: STORAGE_KEYS.API_KEY,
  modeKey: STORAGE_KEYS.API_KEY_STORAGE_MODE,
  settingsKey: 'apiKeyStorageMode',
}

const STREAM_TOKEN_CONFIG: CredentialConfig = {
  valueKey: STORAGE_KEYS.STREAM_TOKEN,
  modeKey: STORAGE_KEYS.STREAM_TOKEN_STORAGE_MODE,
  settingsKey: 'streamTokenStorageMode',
}

function localStorageArea(): Storage | undefined {
  if (typeof window !== 'undefined') return window.localStorage
  return (globalThis as unknown as { localStorage?: Storage }).localStorage
}

function sessionStorageArea(): Storage | undefined {
  if (typeof window !== 'undefined') return window.sessionStorage
  return (globalThis as unknown as { sessionStorage?: Storage }).sessionStorage
}

function readPersistedMode(config: CredentialConfig): CredentialStorageMode | null {
  const mode = localStorageArea()?.getItem(config.modeKey)
  return mode === 'local' || mode === 'session' ? mode : null
}

export function getCredentialStorageMode(config: CredentialConfig): CredentialStorageMode {
  return readPersistedMode(config) ?? 'local'
}

export function setCredentialStorageMode(
  config: CredentialConfig,
  mode: CredentialStorageMode
): boolean {
  const current = getCredentialStorageMode(config)
  if (current === mode) return false

  const source = current === 'session' ? sessionStorageArea() : localStorageArea()
  const target = mode === 'session' ? sessionStorageArea() : localStorageArea()
  const value = source?.getItem(config.valueKey)

  if (value) target?.setItem(config.valueKey, value)
  else target?.removeItem(config.valueKey)

  source?.removeItem(config.valueKey)
  localStorageArea()?.setItem(config.modeKey, mode)
  return true
}

export function getCredential(config: CredentialConfig): string | null {
  const mode = getCredentialStorageMode(config)
  const storage = mode === 'session' ? sessionStorageArea() : localStorageArea()
  return storage?.getItem(config.valueKey) ?? null
}

export function setCredential(
  config: CredentialConfig,
  value: string,
  mode?: CredentialStorageMode
): void {
  const trimmed = value.trim()
  const targetMode = mode ?? getCredentialStorageMode(config)
  if (mode) setCredentialStorageMode(config, mode)

  const target = targetMode === 'session' ? sessionStorageArea() : localStorageArea()
  if (trimmed) target?.setItem(config.valueKey, trimmed)
  else target?.removeItem(config.valueKey)
  localStorageArea()?.setItem(config.modeKey, targetMode)
}

export function clearCredential(config: CredentialConfig): void {
  localStorageArea()?.removeItem(config.valueKey)
  sessionStorageArea()?.removeItem(config.valueKey)
}

export function getApiKey(): string | null {
  return getCredential(API_KEY_CONFIG)
}

export function setApiKey(key: string, mode?: CredentialStorageMode): void {
  setCredential(API_KEY_CONFIG, key, mode)
}

export function clearApiKey(): void {
  clearCredential(API_KEY_CONFIG)
}

export function getApiKeyStorageMode(): CredentialStorageMode {
  return getCredentialStorageMode(API_KEY_CONFIG)
}

export function setApiKeyStorageMode(mode: CredentialStorageMode): boolean {
  return setCredentialStorageMode(API_KEY_CONFIG, mode)
}

export function getStreamToken(): string | null {
  return getCredential(STREAM_TOKEN_CONFIG)
}

export function setStreamToken(token: string, mode?: CredentialStorageMode): void {
  setCredential(STREAM_TOKEN_CONFIG, token, mode)
}

export function clearStreamToken(): void {
  clearCredential(STREAM_TOKEN_CONFIG)
}

export function getStreamTokenStorageMode(): CredentialStorageMode {
  return getCredentialStorageMode(STREAM_TOKEN_CONFIG)
}

export function setStreamTokenStorageMode(mode: CredentialStorageMode): boolean {
  return setCredentialStorageMode(STREAM_TOKEN_CONFIG, mode)
}
