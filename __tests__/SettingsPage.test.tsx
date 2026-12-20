// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('@/lib/storage', () => ({
  getApiKey: vi.fn(() => ''),
  setApiKey: vi.fn(),
  clearApiKey: vi.fn(),
  testApiConnection: vi.fn(),
  getSettings: vi.fn(() => ({ explorer: 'stellar-expert', soundNotification: false })),
  saveSettings: vi.fn(),
}))

vi.mock('@/lib/api', () => ({
  testApiConnection: vi.fn(),
}))

import SettingsPage from '@/app/settings/page'
import { saveSettings, getApiKey } from '@/lib/storage'

describe('SettingsPage sound notification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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