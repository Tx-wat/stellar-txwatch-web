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

describe('SettingsPage API-mode data source panel', () => {
  const originalEnv = { ...process.env }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env = { ...originalEnv }
    delete process.env.NEXT_PUBLIC_API_URL
    vi.mocked(getApiKey).mockReturnValue('')
  })

  afterEach(() => {
    process.env = { ...originalEnv }
  })

  const setApiUrl = (value: string | undefined) => {
    if (value === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL
    } else {
      process.env.NEXT_PUBLIC_API_URL = value
    }
  }

  it('renders the panel heading', () => {
    render(<SettingsPage />)
    expect(screen.getByText(/data source/i)).toBeInTheDocument()
  })

  it('shows localStorage-only mode when API is unconfigured and no key is stored', () => {
    setApiUrl(undefined)
    vi.mocked(getApiKey).mockReturnValue('')
    render(<SettingsPage />)
    expect(screen.getByText(/localStorage-only/i)).toBeInTheDocument()
    expect(screen.getByText(/no API URL configured/i)).toBeInTheDocument()
    expect(screen.getByText(/no API key stored/i)).toBeInTheDocument()
  })

  it('shows localStorage-only mode when API is unconfigured but a key is stored', () => {
    setApiUrl(undefined)
    vi.mocked(getApiKey).mockReturnValue('test-api-key')
    render(<SettingsPage />)
    expect(screen.getByText(/localStorage-only/i)).toBeInTheDocument()
    expect(screen.getByText(/no API URL configured/i)).toBeInTheDocument()
    expect(screen.getByText(/API key stored/i)).toBeInTheDocument()
  })

  it('shows API mode when API is configured and no key is stored', () => {
    setApiUrl('https://api.example.test')
    vi.mocked(getApiKey).mockReturnValue('')
    render(<SettingsPage />)
    expect(screen.getByText(/API mode/i)).toBeInTheDocument()
    expect(screen.getByText(/API URL configured/i)).toBeInTheDocument()
    expect(screen.getByText(/no API key stored/i)).toBeInTheDocument()
  })

  it('shows API mode when API is configured and a key is stored', () => {
    setApiUrl('https://api.example.test')
    vi.mocked(getApiKey).mockReturnValue('test-api-key')
    render(<SettingsPage />)
    expect(screen.getByText(/API mode/i)).toBeInTheDocument()
    expect(screen.getByText(/API URL configured/i)).toBeInTheDocument()
    expect(screen.getByText(/API key stored/i)).toBeInTheDocument()
  })

  it('masks stored credentials and never renders the raw key', () => {
    const secret = ['test', 'api', 'key', 'value'].join('-')
    setApiUrl('https://api.example.test')
    vi.mocked(getApiKey).mockReturnValue(secret)
    render(<SettingsPage />)
    expect(screen.queryByText(secret)).not.toBeInTheDocument()
    expect(screen.getByText(/••••/)).toBeInTheDocument()
  })

  it('includes guidance for enabling API mode', () => {
    render(<SettingsPage />)
    expect(screen.getByText(/NEXT_PUBLIC_API_URL/)).toBeInTheDocument()
  })

  it('renders documentation links with correct routing', () => {
    render(<SettingsPage />)
    const links = screen.getAllByRole('link')
    const hrefs = links.map((link) => link.getAttribute('href'))
    expect(hrefs.some((href) => href && /docs/i.test(href))).toBe(true)
  })
})