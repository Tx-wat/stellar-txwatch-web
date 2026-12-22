// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('@/lib/storage', () => ({
  testApiConnection: vi.fn(),
  getSettings: vi.fn(() => ({
    explorer: 'stellar-expert',
    soundNotification: false,
    pushNotification: false,
    apiKeyStorageMode: 'local',
  })),
  saveSettings: vi.fn(),
}))

vi.mock('@/lib/credentialStorage', () => ({
  getApiKey: vi.fn(() => ''),
  getApiKeyStorageMode: vi.fn(() => 'local'),
  setApiKeyStorageMode: vi.fn(),
  setApiKey: vi.fn(),
  clearApiKey: vi.fn(),
}))

vi.mock('@/lib/api', () => ({
  testApiConnection: vi.fn(),
}))

import SettingsPage from '@/app/settings/page'
import {
  getApiKey,
  getApiKeyStorageMode,
  setApiKeyStorageMode,
} from '@/lib/credentialStorage'
import { saveSettings } from '@/lib/storage'
import { testApiConnection } from '@/lib/api'

describe('SettingsPage sound notification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getApiKey).mockReturnValue('')
    vi.mocked(getApiKeyStorageMode).mockReturnValue('local')
    vi.restoreAllMocks()
  })

  it('renders the sound notification toggle', () => {
    render(<SettingsPage />)
    expect(screen.getByLabelText('Enable sound notifications')).toBeInTheDocument()
  })

  it('calls saveSettings when toggle is changed', () => {
    render(<SettingsPage />)
    const checkbox = screen.getByLabelText('Enable sound notifications')
    fireEvent.click(checkbox)
    expect(saveSettings).toHaveBeenCalledWith({ soundNotification: true })
  })

  it('renders the masked key and persisted storage mode', () => {
    vi.mocked(getApiKey).mockReturnValue('abcd1234567890wxyz')
    vi.mocked(getApiKeyStorageMode).mockReturnValue('session')

    render(<SettingsPage />)

    expect(screen.getByText(/abcd.*wxyz/)).toBeInTheDocument()
    expect(screen.getByText(/Active mode: Session/)).toBeInTheDocument()
  })

  it('requires confirmation before switching storage mode', () => {
    vi.mocked(getApiKey).mockReturnValue('abcd1234567890wxyz')
    vi.mocked(getApiKeyStorageMode).mockReturnValue('local')
    vi.spyOn(window, 'confirm').mockReturnValue(true)

    render(<SettingsPage />)
    fireEvent.click(screen.getByRole('radio', { name: 'Session storage' }))

    expect(window.confirm).toHaveBeenCalled()
    expect(setApiKeyStorageMode).toHaveBeenCalledWith('session')
  })
})

describe('SettingsPage test connection (issue #733)', () => {
  const originalApiUrl = process.env.NEXT_PUBLIC_API_URL

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getApiKeyStorageMode).mockReturnValue('local')
  })

  afterEach(() => {
    process.env.NEXT_PUBLIC_API_URL = originalApiUrl
  })

  it('reports the connected state via the shared lib/api implementation', async () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com'
    vi.mocked(getApiKey).mockReturnValue('abcd1234567890wxyz')
    vi.mocked(testApiConnection).mockResolvedValue({
      ok: true,
      status: 200,
      message: 'Connected (200)',
    })

    render(<SettingsPage />)
    fireEvent.click(screen.getByRole('button', { name: /test connection/i }))

    expect(await screen.findByText('Connected (200)')).toBeInTheDocument()
    expect(screen.getByText('Connected')).toBeInTheDocument()
    expect(testApiConnection).toHaveBeenCalledWith(expect.any(AbortSignal))
  })

  it('reports the unconfigured state without calling the shared implementation', async () => {
    delete process.env.NEXT_PUBLIC_API_URL
    vi.mocked(getApiKey).mockReturnValue('abcd1234567890wxyz')

    render(<SettingsPage />)
    fireEvent.click(screen.getByRole('button', { name: /test connection/i }))

    expect(
      await screen.findByText(/NEXT_PUBLIC_API_URL is not configured/)
    ).toBeInTheDocument()
    expect(testApiConnection).not.toHaveBeenCalled()
  })
})
