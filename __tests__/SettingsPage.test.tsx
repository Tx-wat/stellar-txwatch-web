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
import { saveSettings, getSettings } from '@/lib/storage'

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

describe('SettingsPage conflict policy', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getSettings).mockReturnValue({ explorer: 'stellar-expert', soundNotification: false })
  })

  it('renders the conflict policy section with all policy options', () => {
    render(<SettingsPage />)
    expect(screen.getByText(/conflict/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/last updated wins/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/per-field merge/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/manual review/i)).toBeInTheDocument()
  })

  it('renders plain-language trade-off copy for the policies', () => {
    render(<SettingsPage />)
    expect(screen.getByText(/newest/i)).toBeInTheDocument()
    expect(screen.getByText(/field/i)).toBeInTheDocument()
    expect(screen.getByText(/review/i)).toBeInTheDocument()
  })

  it('defaults to last-updated-wins when no policy is persisted', () => {
    render(<SettingsPage />)
    const lww = screen.getByLabelText(/last updated wins/i)
    expect(lww).toBeChecked()
  })

  it('reflects a persisted policy from settings', () => {
    vi.mocked(getSettings).mockReturnValue({
      explorer: 'stellar-expert',
      soundNotification: false,
      conflictPolicy: 'manual',
    })
    render(<SettingsPage />)
    expect(screen.getByLabelText(/manual review/i)).toBeChecked()
  })

  it('persists a changed policy through saveSettings', () => {
    render(<SettingsPage />)
    fireEvent.click(screen.getByLabelText(/per-field merge/i))
    expect(saveSettings).toHaveBeenCalledWith({ conflictPolicy: 'field-merge' })
  })
})